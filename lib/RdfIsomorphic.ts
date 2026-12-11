import type * as RDF from '@rdfjs/types';
import murmurHash3 from 'imurmurhash';
import { DataFactory } from 'rdf-data-factory';
import { termToString } from 'rdf-string';
import { everyTerms, getBlankNodes, getTerms, someTerms, uniqTerms, getTermsNested } from 'rdf-terms';

const DF = new DataFactory<RDF.BaseQuad>();

/**
 * Determines if the two given graphs are isomorphic.
 *
 * @param {Quad[]} graphA An array of quads, order is not important.
 * @param {Quad[]} graphB An array of quads, order is not important.
 * @return {boolean} If the two given graphs are isomorphic.
 */
export function isomorphic<TQ extends RDF.BaseQuad = RDF.Quad>(graphA: TQ[], graphB: TQ[]): boolean {
  return Boolean(getBijection(graphA, graphB));
}

/**
 * Calculate a hash of graphA blank nodes to graphB blank nodes.
 * This represents a bijection from graphA's blank nodes to graphB's blank nodes.
 *
 * @param {Quad[]} graphA An array of quads, order is not important.
 * @param {Quad[]} graphB An array of quads, order is not important.
 * @return {IBijection} A hash representing a bijection, or null if none could be found.
 */
export function getBijection<TQ extends RDF.BaseQuad = RDF.Quad>(graphA: TQ[], graphB: TQ[]): IBijection | null {
  // Check if all (non-blanknode-containing) quads in the two graphs are equal.
  // We do this by creating a hash-based index for both graphs.
  const nonBlankIndexA: Record<string, boolean> = indexGraph(getQuadsWithoutBlankNodes(graphA));
  const nonBlankIndexB: Record<string, boolean> = indexGraph(getQuadsWithoutBlankNodes(graphB));
  if (Object.keys(nonBlankIndexA).length !== Object.keys(nonBlankIndexB).length) {
    return null;
  }
  for (const key in nonBlankIndexA) {
    if (nonBlankIndexA[key] !== nonBlankIndexB[key]) {
      return null;
    }
  }

  // Pre-process data that needs to be present in each iteration of getBijectionInner.
  const blankQuadsA: TQ[] = uniqGraph(getQuadsWithBlankNodes(graphA));
  const blankQuadsB: TQ[] = uniqGraph(getQuadsWithBlankNodes(graphB));
  const blankNodesA: RDF.BlankNode[] = getGraphBlankNodes(graphA);
  const blankNodesB: RDF.BlankNode[] = getGraphBlankNodes(graphB);

  return getBijectionInner(blankQuadsA, blankQuadsB, blankNodesA, blankNodesB);
}

export function getBijectionInner<TQ extends RDF.BaseQuad = RDF.Quad>(
  blankQuadsA: TQ[],
  blankQuadsB: TQ[],
  blankNodesA: RDF.BlankNode[],
  blankNodesB: RDF.BlankNode[],
  groundedHashesA?: ITermHash,
  groundedHashesB?: ITermHash,
): IBijection | null {
  if (!groundedHashesA) {
    groundedHashesA = {};
  }
  if (!groundedHashesB) {
    groundedHashesB = {};
  }

  // Hash every term based on the signature of the quads if appears in.
  const [ hashesA, ungroundedHashesA ] = hashTerms(blankQuadsA, blankNodesA, groundedHashesA);
  const [ hashesB, ungroundedHashesB ] = hashTerms(blankQuadsB, blankNodesB, groundedHashesB);

  // Break quickly if a graph contains a grounded node that is not contained in the other graph.
  if (Object.keys(hashesA).length !== Object.keys(hashesB).length) {
    return null;
  }
  for (const hashKeyA in hashesA) {
    if (!hasValue(hashesB, hashesA[hashKeyA])) {
      return null;
    }
  }

  // Map the blank nodes from graph A to the blank nodes of graph B using the created hashes.
  // Grounded hashes will also be equal, but not needed here, we will need them in the next recursion
  // (as we only recurse on grounded nodes).
  let bijection: IBijection | null = {};
  for (const blankNodeA of blankNodesA) {
    const blankNodeAString: string = termToString(blankNodeA);
    const blankNodeAHash: number = ungroundedHashesA[blankNodeAString];
    for (const blankNodeBString in ungroundedHashesB) {
      if (ungroundedHashesB[blankNodeBString] === blankNodeAHash) {
        bijection[blankNodeAString] = blankNodeBString;
        delete ungroundedHashesB[blankNodeBString];
        break;
      }
    }
  }

  // Check if all nodes from graph A and B are present in the bijection,
  // if not, speculatively mark pairs with matching ungrounded hashes as bijected, and recurse.
  const bijectionA: string[] = Object.keys(bijection).sort((a, b) => a.localeCompare(b));
  const bijectionB: string[] = hashValues(bijection).sort((a, b) => a.localeCompare(b));
  const nodesA: string[] = blankNodesA.map(termToString).sort((a, b) => a.localeCompare(b));
  const nodesB: string[] = blankNodesB.map(termToString).sort((a, b) => a.localeCompare(b));
  if (!arraysEqual(bijectionA, nodesA) || !arraysEqual(bijectionB, nodesB)) {
    // I have not yet been able to find any pathological cases where this code is reached.
    // This may be removable, but let's wait until someone proves that.
    bijection = null;

    for (const blankNodeA of blankNodesA) {
      // Only replace ungrounded node hashes
      const blankNodeAString: string = termToString(blankNodeA);
      if (!hashesA[blankNodeAString]) {
        for (const blankNodeB of blankNodesB) {
          // Only replace ungrounded node hashes
          const blankNodeBString: string = termToString(blankNodeB);
          if (!hashesB[blankNodeBString] &&
            ungroundedHashesA[blankNodeAString] === ungroundedHashesB[blankNodeBString]) {
            const hash: number = hashNumber(blankNodeAString);
            bijection = getBijectionInner(
              blankQuadsA,
              blankQuadsB,
              blankNodesA,
              blankNodesB,
              { ...hashesA, [blankNodeAString]: hash },
              { ...hashesB, [blankNodeBString]: hash },
            );
          }
        }
      }
    }
  }

  return bijection;
}

function arraysEqual(array1: any[], array2: any[]): boolean {
  if (array1.length !== array2.length) {
    return false;
  }
  for (let i = array1.length; i--;) {
    if (array1[i] !== array2[i]) {
      return false;
    }
  }

  return true;
}

/**
 * Get all values from the given hash
 * @param hash A hash.
 * @return {any[]} The array of values.
 */
export function hashValues(hash: IBijection): string[] {
  return Object.values(hash);
}

/**
 * Check if the given hash contains the given value.
 * @param hash A hash.
 * @param {string} value A value.
 * @return {boolean} If it contains the value.
 */
export function hasValue(hash: Record<string, number | string>, value: number | string): boolean {
  for (const hashValue in hash) {
    if (hash[hashValue] === value) {
      return true;
    }
  }
  return false;
}

/**
 * Get all quads with blank nodes.
 * @param {Quad[]} graph An array of quads.
 * @return {Quad[]} An array of quads with blank nodes
 */
export function getQuadsWithBlankNodes<TQ extends RDF.BaseQuad = RDF.Quad>(graph: TQ[]): TQ[] {
  return graph.filter((quad: TQ) => someTerms(quad, (value: RDF.Term) => value.termType === 'BlankNode' ||
      (value.termType === 'Quad' && getTermsNested(value).some(term => term.termType === 'BlankNode'))));
}

/**
 * Get all quads without blank nodes.
 * @param {Quad[]} graph An array of quads.
 * @return {Quad[]} An array of quads without blank nodes
 */
export function getQuadsWithoutBlankNodes<TQ extends RDF.BaseQuad = RDF.Quad>(graph: TQ[]): TQ[] {
  return graph.filter((quad: TQ) => everyTerms(quad, (value: RDF.Term) => value.termType !== 'BlankNode' &&
      !(value.termType === 'Quad' && getTermsNested(value).some(term => term.termType === 'BlankNode'))));
}

/**
 * Prefix the given string with a tag and its length, so that concatenations of such strings are unambiguous.
 * @param {string} tag A tag identifying what the string encodes.
 * @param {string} value The string to prefix.
 * @return {string} The tag, the string's length, `:` and the string.
 */
function toLengthPrefixed(tag: string, value: string): string {
  return `${tag}${value.length}:${value}`;
}

/**
 * Convert the given term to a key that, unlike termToString, is unique for each term with valid IRIs.
 * @param {Term} term A term.
 * @return {string} The term's type initial, length, `:` and string, with the keys of quoted triples nested.
 */
export function termToKey(term: RDF.Term): string {
  return toLengthPrefixed(
    term.termType[0],
    term.termType === 'Quad' ? getTerms(term).map(termToKey).join('') : termToString(term),
  );
}

/**
 * Convert the given key back to a term.
 * @param {string} key A key created by termToKey.
 * @return {Term} The term the key was created from.
 */
export function keyToTerm(key: string): RDF.Term {
  return readKey(key, 0)[0];
}

/**
 * Read the key that starts at the given position.
 * @param {string} key A string containing a key created by termToKey.
 * @param {number} start The position of the key's type initial.
 * @return {[Term, number]} The term of the key and the position right after the key.
 */
function readKey(key: string, start: number): [RDF.Term, number] {
  const colon = key.indexOf(':', start);
  const end = colon + 1 + Number.parseInt(key.slice(start + 1, colon), 10);
  const value = key.slice(colon + 1, end);
  switch (key[start]) {
    case 'N':
      return [ DF.namedNode(value), end ];
    case 'B':
      return [ DF.blankNode(value.slice(2)), end ];
    case 'L':
      return [ stringToLiteral(value), end ];
    case 'V':
      return [ DF.variable(value.slice(1)), end ];
    case 'D':
      return [ DF.defaultGraph(), end ];
    default: {
      const terms: RDF.Term[] = [];
      for (let position = colon + 1; position < end;) {
        const [ term, next ] = readKey(key, position);
        terms.push(term);
        position = next;
      }
      return [ DF.quad(terms[0], terms[1], terms[2], terms[3]), end ];
    }
  }
}

/**
 * Convert the termToString representation of a literal back to a literal.
 * Unlike rdf-string's stringToTerm, this does not fail on values containing `--`.
 * @param {string} value A literal string created by termToString.
 * @return {Literal} The literal.
 */
function stringToLiteral(value: string): RDF.Literal {
  // Valid datatype IRIs and language tags contain no quotes, so the last quote closes the value.
  const quote = value.lastIndexOf('"');
  const lexical = value.slice(1, quote);
  const suffix = value.slice(quote + 1);
  if (suffix.startsWith('^^')) {
    return DF.literal(lexical, DF.namedNode(suffix.slice(2)));
  }
  if (suffix.startsWith('@')) {
    const [ language, direction ] = suffix.slice(1).split('--');
    return DF.literal(lexical, direction ? { language, direction: <'ltr' | 'rtl'> direction } : language);
  }
  return DF.literal(lexical);
}

/**
 * Create a hash-based index of the given graph.
 * @param {Quad[]} graph An array of quads, the order does not matter.
 * @return {{[p: string]: boolean}} A hash-based datastructure representing the graph.
 */
export function indexGraph<TQ extends RDF.BaseQuad = RDF.Quad>(graph: TQ[]): Record<string, boolean> {
  const index: Record<string, boolean> = {};
  for (const quad of graph) {
    index[termToKey(quad)] = true;
  }
  return index;
}

/**
 * Create a graph from the given hash-based index.
 * @param {{[p: string]: boolean}} indexedGraph A hash-based datastructure representing the graph.
 * @return {Quad[]} An array of quads, the order does not matter.
 */
export function deindexGraph<TQ extends RDF.BaseQuad = RDF.Quad>(indexedGraph: Record<string, boolean>): TQ[] {
  return Object.keys(indexedGraph).map(key => <TQ> keyToTerm(key));
}

/**
 * Unique-ify the given RDF graph based on strict equality.
 * The output graph will consist of new quad and term instances.
 * @param {Quad[]} graph An input graph.
 * @return {Quad[]} The input graph without duplicates.
 */
export function uniqGraph<TQ extends RDF.BaseQuad = RDF.Quad>(graph: TQ[]): TQ[] {
  return deindexGraph(indexGraph(graph));
}

/**
 * Find all blank nodes in the given graph.
 * @param {Quad[]} graph An array of quads.
 * @return {BlankNode[]} A list of (unique) blank nodes.
 */
export function getGraphBlankNodes<TQ extends RDF.BaseQuad = RDF.Quad>(graph: TQ[]): RDF.BlankNode[] {
  return uniqTerms(graph.map((quad: TQ) => getBlankNodes(getTermsNested(quad)))
    .reduce((acc: RDF.BlankNode[], val: RDF.BlankNode[]) => [ ...acc, ...val ], []));
}

/**
 * Create term hashes for the given set of quads and blank node terms.
 *
 * @param {Quad[]} quads A set of quads.
 * @param {Term[]} terms Blank node terms.
 * @param {ITermHash} groundedHashes Grounded term hashes that are used to create more specific signatures
 *                                   of other terms, because they are based on non-blank nodes and grounded blank nodes.
 * @return {[ITermHash]} A tuple of grounded and ungrounded hashes.
 */
export function hashTerms<TQ extends RDF.BaseQuad = RDF.Quad>(
  quads: TQ[],
  terms: RDF.Term[],
  groundedHashes: ITermHash,
): [ITermHash, ITermHash] {
  const hashes: ITermHash = { ...groundedHashes };
  const ungroundedHashes: ITermHash = {};
  let hashNeeded = true;

  // Iteratively mark nodes as grounded.
  // If a node is marked as grounded, then the next iteration can lead to new grounded states
  while (hashNeeded) {
    const initialGroundedNodesCount: number = Object.keys(hashes).length;
    for (const term of terms) {
      const termString: string = termToString(term);
      if (!hashes[termString]) {
        const [ grounded, hash ] = hashTerm(term, quads, hashes);
        if (grounded) {
          hashes[termString] = hash;
        }
        ungroundedHashes[termString] = hash;
      }
    }

    // All terms that have a unique hash at this point can be marked as grounded
    const uniques: Map<number, string | boolean> = new Map();
    for (const termKey in ungroundedHashes) {
      const hash = ungroundedHashes[termKey];
      if (uniques.get(hash) === undefined) {
        uniques.set(hash, termKey);
      } else {
        uniques.set(hash, false);
      }
    }
    for (const [ hash, value ] of uniques.entries()) {
      if (value) {
        hashes[<string> value] = hash;
      }
    }

    // Check if the loop needs to terminate
    hashNeeded = initialGroundedNodesCount !== Object.keys(hashes).length;
  }

  return [ hashes, ungroundedHashes ];
}

/**
 * Generate a hash for the given term based on the signature of the quads it appears in.
 *
 * Signatures are made up of grounded terms in quads that are associated with a term,
 * i.e., everything except for ungrounded blank nodes.
 * The hash is created by hashing a sorted list of each quad's signature,
 * where each quad signature is a concatenation of the signatures of its terms.
 *
 * Terms are considered grounded if they are a member in the given hash AND if they are not the given term.
 *
 * @param {Term} term The term to get the hash around.
 * @param {Quad[]} quads The quads to include in the hashing.
 * @param {ITermHash} hashes A grounded term hash object.
 * @return {[boolean , number]} A tuple indicating if the given term is grounded in all the given quads, and the hash.
 */
export function hashTerm<TQ extends RDF.BaseQuad = RDF.Quad>(term: RDF.Term, quads: TQ[], hashes: ITermHash):
[boolean, number] {
  const quadSignatures = [];
  let grounded = true;
  for (const quad of quads) {
    const terms = getTermsNested(quad);
    if (terms.some((quadTerm: RDF.Term) => quadTerm.equals(term))) {
      quadSignatures.push(quadToSignature(quad, hashes, term));
      for (const quadTerm of terms) {
        if (!isTermGrounded(quadTerm, hashes) && !quadTerm.equals(term)) {
          grounded = false;
        }
      }
    }
  }
  const hash: number = hashNumber(quadSignatures.sort().join(''));
  return [ grounded, hash ];
}

/**
 * Create a number hash.
 * @param {string} data Something to hash.
 * @return {string} A hash string.
 */
export function hashNumber(data: string): number {
  return murmurHash3().hash(data).result();
}

/**
 * Convert the given quad to a string signature by concatenating its term signatures, for use in the hash structure.
 * @param {Quad} quad A quad.
 * @param {ITermHash} hashes A grounded term hash object.
 * @param {Term} term A target term to compare with.
 * @return {string} A string signature.
 */
export function quadToSignature<TQ extends RDF.BaseQuad = RDF.Quad>(
  quad: TQ,
  hashes: ITermHash,
  term: RDF.Term,
): string {
  return getTerms(quad).map((quadTerm: RDF.Term) => termToSignature(quadTerm, hashes, term)).join('');
}

/**
 * Convert the given term to a string signature so that it can be used in the hash structure.
 * @param {Term} term A term.
 * @param {ITermHash} hashes A grounded term hash object.
 * @param {Term} target A target term to compare with.
 * @return {string} A string signature.
 */
export function termToSignature(term: RDF.Term, hashes: ITermHash, target: RDF.Term): string {
  if (term.equals(target)) {
    return '@self';
  }
  if (term.termType === 'BlankNode') {
    const hash: number | undefined = hashes[termToString(term)];
    return hash === undefined ? '@blank' : toLengthPrefixed('#', hash.toString());
  }
  if (term.termType === 'Quad') {
    return toLengthPrefixed('Q', quadToSignature(term, hashes, target));
  }
  return termToKey(term);
}

/**
 * Check if a term is grounded.
 *
 * A term is grounded if it is not a blank node
 * or if it included in the given hash of grounded nodes.
 *
 * @param {Term} term A term.
 * @param {ITermHash} hashes A grounded term hash object.
 * @return {boolean} If the given term is grounded.
 */
export function isTermGrounded(term: RDF.Term, hashes: ITermHash): boolean {
  return (
    term.termType !== 'BlankNode' &&
    !(term.termType === 'Quad' && getTermsNested(term).some(subTerm => !isTermGrounded(subTerm, hashes)))
  ) || Boolean(hashes[termToString(term)]);
}

export type ITermHash = Record<string, number>;

export type IBijection = Record<string, string>;
