import { createReadStream, readdirSync } from 'node:fs';
import path from 'node:path';
import type * as RDF from '@rdfjs/types';
import { arrayifyStream } from 'arrayify-stream';
import { StreamParser } from 'n3';
import { DataFactory } from 'rdf-data-factory';
import {
  deindexGraph,
  getBijection,
  getGraphBlankNodes,
  getQuadsWithBlankNodes,
  getQuadsWithoutBlankNodes,
  hashTerm,
  hashTerms,
  hashValues,
  hasValue,
  indexGraph,
  isBijectionValid,
  isomorphic,
  isTermGrounded,
  keyToTerm,
  quadToSignature,
  hashNumber,
  termToKey,
  termToSignature,
  uniqGraph,
} from '../lib/RdfIsomorphic';

const DF = new DataFactory<RDF.BaseQuad>();

describe('isomorphic', () => {
  const pathIsomorphic = path.join(__dirname, 'assets', 'isomorphic');
  const pathNonIsomorphic = path.join(__dirname, 'assets', 'non_isomorphic');
  loadIsomorphicFiles(pathIsomorphic, true);
  loadIsomorphicFiles(pathNonIsomorphic, false);

  describe('for pathological cases', () => {
    /* These cases are not possible in practise, as RDF does not allow blank predicates. */
    it('should be isomorphic for 2 graphs with single full-blank triples', () => {
      const graphA = [
        DF.quad(
          DF.blankNode('a1'),
          DF.blankNode('b1'),
          DF.blankNode('c1'),
        ),
      ];
      const graphB = [
        DF.quad(
          DF.blankNode('a2'),
          DF.blankNode('b2'),
          DF.blankNode('c2'),
        ),
      ];
      expect(isomorphic(graphA, graphB)).toBe(true);
    });

    it('should be isomorphic for 2 graphs with two unconnected full-blank triples', () => {
      const graphA = [
        DF.quad(
          DF.blankNode('a1'),
          DF.blankNode('b1'),
          DF.blankNode('c1'),
        ),
        DF.quad(
          DF.blankNode('d1'),
          DF.blankNode('e1'),
          DF.blankNode('f1'),
        ),
      ];
      const graphB = [
        DF.quad(
          DF.blankNode('a2'),
          DF.blankNode('b2'),
          DF.blankNode('c2'),
        ),
        DF.quad(
          DF.blankNode('d2'),
          DF.blankNode('e2'),
          DF.blankNode('f2'),
        ),
      ];
      expect(isomorphic(graphA, graphB)).toBe(true);
    });

    it('should be isomorphic for 2 graphs with two connected full-blank triples', () => {
      const graphA = [
        DF.quad(
          DF.blankNode('a1'),
          DF.blankNode('b1'),
          DF.blankNode('c1'),
        ),
        DF.quad(
          DF.blankNode('c1'),
          DF.blankNode('e1'),
          DF.blankNode('f1'),
        ),
      ];
      const graphB = [
        DF.quad(
          DF.blankNode('a2'),
          DF.blankNode('b2'),
          DF.blankNode('c2'),
        ),
        DF.quad(
          DF.blankNode('c2'),
          DF.blankNode('e2'),
          DF.blankNode('f2'),
        ),
      ];
      expect(isomorphic(graphA, graphB)).toBe(true);
    });

    it('should be isomorphic for 2 graphs with two connected partially-blank triples', () => {
      const graphA = [
        DF.quad(
          DF.namedNode('a1'),
          DF.blankNode('b1'),
          DF.blankNode('c1'),
        ),
        DF.quad(
          DF.blankNode('c1'),
          DF.blankNode('e1'),
          DF.blankNode('f1'),
        ),
      ];
      const graphB = [
        DF.quad(
          DF.namedNode('a1'),
          DF.blankNode('b2'),
          DF.blankNode('c2'),
        ),
        DF.quad(
          DF.blankNode('c2'),
          DF.blankNode('e2'),
          DF.blankNode('f2'),
        ),
      ];
      expect(isomorphic(graphA, graphB)).toBe(true);
    });

    it('should be isomorphic for 2 equal graphs where one contains duplicates', () => {
      const graphA = [
        DF.quad(
          DF.namedNode('a1'),
          DF.blankNode('b1'),
          DF.blankNode('c1'),
        ),
      ];
      const graphB = [
        DF.quad(
          DF.namedNode('a1'),
          DF.blankNode('b2'),
          DF.blankNode('c2'),
        ),
        DF.quad(
          DF.namedNode('a1'),
          DF.blankNode('b2'),
          DF.blankNode('c2'),
        ),
        DF.quad(
          DF.namedNode('a1'),
          DF.blankNode('b2'),
          DF.blankNode('c2'),
        ),
      ];
      expect(isomorphic(graphA, graphB)).toBe(true);
    });

    it('should not be isomorphic for 2 graphs with single full-blank triples', () => {
      const graphA = [
        DF.quad(
          DF.blankNode('a1'),
          DF.blankNode('b1'),
          DF.blankNode('a1'),
        ),
      ];
      const graphB = [
        DF.quad(
          DF.blankNode('a2'),
          DF.blankNode('b2'),
          DF.blankNode('c2'),
        ),
      ];
      expect(isomorphic(graphA, graphB)).toBe(false);
    });
  });

  describe('for pairs of blank nodes that link to each other', () => {
    // The two nodes of a pair can not be distinguished, so they are never grounded.
    function createPairs(...predicates: string[]): RDF.BaseQuad[] {
      return predicates.flatMap((predicate, index) => {
        const [ nodeA, nodeB ] = [ DF.blankNode(`a${index}`), DF.blankNode(`b${index}`) ];
        return [ DF.quad(nodeA, DF.namedNode(predicate), nodeB), DF.quad(nodeB, DF.namedNode(predicate), nodeA) ];
      });
    }

    it('should be isomorphic for the same predicates', () => {
      expect(isomorphic(createPairs('p', 'q', 'q'), createPairs('q', 'p', 'q'))).toBe(true);
    });

    it('should not be isomorphic for different predicates', () => {
      expect(isomorphic(createPairs('p', 'q'), createPairs('p', 'r'))).toBe(false);
    });

    it('should not be isomorphic for different numbers of the same predicates', () => {
      expect(isomorphic(createPairs('p', 'q', 'q'), createPairs('p', 'p', 'q'))).toBe(false);
    });
  });

  describe('for literals that contain signature syntax', () => {
    it('should not be isomorphic for one quad whose literal spells out two quad signatures', () => {
      const graphA = [
        DF.quad(DF.blankNode('x'), DF.namedNode('p'), DF.literal('a')),
        DF.quad(DF.blankNode('x'), DF.namedNode('p'), DF.literal('b')),
      ];
      const graphB = [ DF.quad(DF.blankNode('y'), DF.namedNode('p'), DF.literal('a"|@self|<p>|"b')) ];
      expect(isomorphic(graphA, graphB)).toBe(false);
    });
  });

  describe('for literals containing --', () => {
    it('should be isomorphic for blank quads with the same literal', () => {
      const graphA = [ DF.quad(DF.blankNode('a'), DF.namedNode('p'), DF.literal('a--b')) ];
      const graphB = [ DF.quad(DF.blankNode('b'), DF.namedNode('p'), DF.literal('a--b')) ];
      expect(isomorphic(graphA, graphB)).toBe(true);
    });
  });

  describe('for the empty IRI and the default graph', () => {
    const emptyIri = DF.namedNode('');

    it('should not be isomorphic for a quad in <> and in the default graph', () => {
      const graphA = [ DF.quad(DF.namedNode('s'), DF.namedNode('p'), DF.namedNode('o'), emptyIri) ];
      const graphB = [ DF.quad(DF.namedNode('s'), DF.namedNode('p'), DF.namedNode('o')) ];
      expect(isomorphic(graphA, graphB)).toBe(false);
    });

    it('should not be isomorphic for a blank quad in <> and in the default graph', () => {
      const graphA = [ DF.quad(DF.blankNode('a'), DF.namedNode('p'), DF.namedNode('o'), emptyIri) ];
      const graphB = [ DF.quad(DF.blankNode('b'), DF.namedNode('p'), DF.namedNode('o')) ];
      expect(isomorphic(graphA, graphB)).toBe(false);
    });

    it('should be isomorphic for blank quads with <> in every position', () => {
      const graphA = [ DF.quad(emptyIri, emptyIri, DF.blankNode('a'), emptyIri) ];
      const graphB = [ DF.quad(emptyIri, emptyIri, DF.blankNode('b'), emptyIri) ];
      expect(isomorphic(graphA, graphB)).toBe(true);
    });
  });
});

describe('getBijection', () => {
  const p = DF.namedNode('ex:p');
  const edge = (a: string, b: string): RDF.BaseQuad => DF.quad(DF.blankNode(a), p, DF.blankNode(b));

  function expectValidBijection(graphA: RDF.BaseQuad[], graphB: RDF.BaseQuad[]): void {
    const bijection = getBijection(graphA, graphB)!;
    expect(bijection).not.toBeNull();
    const mapped = graphA.map(quad => `${bijection[`_:${quad.subject.value}`]} ${bijection[`_:${quad.object.value}`]}`);
    const expected = graphB.map(quad => `_:${quad.subject.value} _:${quad.object.value}`);
    expect(mapped.sort()).toEqual(expected.sort());
    expect(new Set(Object.values(bijection)).size).toBe(Object.keys(bijection).length);
  }

  it('should return null for two 2-cycles vs one 4-cycle', () => {
    const twoCycles = [ edge('a', 'b'), edge('b', 'a'), edge('c', 'd'), edge('d', 'c') ];
    const oneCycle = [ edge('u', 'v'), edge('v', 'w'), edge('w', 'x'), edge('x', 'u') ];
    expect(getBijection(twoCycles, oneCycle)).toBeNull();
    expect(getBijection(oneCycle, twoCycles)).toBeNull();
  });

  it('should return null for two 3-cycles vs one 6-cycle', () => {
    const twoCycles = [
      edge('a', 'b'),
      edge('b', 'c'),
      edge('c', 'a'),
      edge('d', 'e'),
      edge('e', 'f'),
      edge('f', 'd'),
    ];
    const oneCycle = [
      edge('a', 'b'),
      edge('b', 'c'),
      edge('c', 'd'),
      edge('d', 'e'),
      edge('e', 'f'),
      edge('f', 'a'),
    ];
    expect(getBijection(twoCycles, oneCycle)).toBeNull();
  });

  it('should return a valid bijection for a reordered 4-cycle', () => {
    const oneCycle = [ edge('u', 'v'), edge('v', 'w'), edge('w', 'x'), edge('x', 'u') ];
    const reordered = [ edge('m1', 'm2'), edge('m4', 'm1'), edge('m2', 'm3'), edge('m3', 'm4') ];
    expectValidBijection(oneCycle, reordered);
    expectValidBijection(reordered, oneCycle);
  });

  it('should return a valid bijection for reordered 2-cycles', () => {
    const twoCycles = [ edge('a', 'b'), edge('b', 'a'), edge('c', 'd'), edge('d', 'c') ];
    const reordered = [ edge('x', 'w'), edge('z', 'y'), edge('w', 'x'), edge('y', 'z') ];
    expectValidBijection(twoCycles, reordered);
  });

  it('should handle many equal parts next to parts that do not match', () => {
    const cycles = (label: string, sizes: number[]): RDF.BaseQuad[] => sizes.flatMap((size, i) =>
      Array.from({ length: size }, (_, j) => edge(`${label}${i}-${j}`, `${label}${i}-${(j + 1) % size}`)));
    const fours = Array.from<number>({ length: 20 }).fill(4);
    expect(getBijection(cycles('a', [ ...fours, 3, 5 ]), cycles('b', [ ...fours, 4, 4 ]))).toBeNull();
    expect(getBijection(cycles('a', [ ...fours, 3, 3 ]), cycles('b', [ ...fours, 6 ]))).toBeNull();
    expectValidBijection(cycles('a', [ ...fours, 3, 5 ]), cycles('b', [ 5, ...fours, 3 ]));
  });

  it('should return a valid bijection if the labels of equivalent nodes have the same hash', () => {
    const complete = (labels: string[]): RDF.BaseQuad[] => labels
      .flatMap(a => labels.filter(b => b !== a).map(b => edge(a, b)));
    expect(hashNumber('_:n3uo')).toBe(hashNumber('_:n2rwl'));
    expectValidBijection(complete([ 'n3uo', 'n2rwl', 'x', 'y' ]), complete([ 'a', 'b', 'c', 'd' ]));
  });

  it('should return null if only the quads between uniquely identified nodes differ', () => {
    const cycles = [ edge('a', 'b'), edge('b', 'a'), edge('c', 'd'), edge('d', 'c') ];
    const name = (label: string): RDF.BaseQuad => DF.quad(DF.blankNode(label), p, DF.literal(label));
    const names = [ name('x'), name('y') ];
    expect(getBijection([ ...cycles, ...names, edge('x', 'y') ], [ ...cycles, ...names, edge('y', 'x') ])).toBeNull();
  });
});

describe('isBijectionValid', () => {
  const p = DF.namedNode('ex:p');

  it('should be false for graphs with a different number of quads', () => {
    expect(isBijectionValid(
      { '_:a': '_:b' },
      [ DF.quad(DF.blankNode('a'), p, DF.namedNode('ex:o')) ],
      [],
    )).toBe(false);
  });

  it('should be true if every quad is mapped onto the other graph', () => {
    expect(isBijectionValid(
      { '_:a': '_:x', '_:b': '_:y' },
      [ DF.quad(DF.blankNode('a'), p, DF.blankNode('b')), DF.quad(DF.blankNode('b'), p, DF.literal('a b')) ],
      [ DF.quad(DF.blankNode('y'), p, DF.literal('a b')), DF.quad(DF.blankNode('x'), p, DF.blankNode('y')) ],
    )).toBe(true);
  });

  it('should be false if a quad is not mapped onto the other graph', () => {
    expect(isBijectionValid(
      { '_:a': '_:x', '_:b': '_:y' },
      [ DF.quad(DF.blankNode('a'), p, DF.blankNode('b')), DF.quad(DF.blankNode('b'), p, DF.blankNode('a')) ],
      [ DF.quad(DF.blankNode('x'), p, DF.blankNode('y')), DF.quad(DF.blankNode('y'), p, DF.blankNode('y')) ],
    )).toBe(false);
  });

  it('should be false if a quad is in the default graph and the other in the empty named graph', () => {
    expect(isBijectionValid(
      { '_:a': '_:x' },
      [ DF.quad(DF.blankNode('a'), p, DF.namedNode('ex:o'), DF.defaultGraph()) ],
      [ DF.quad(DF.blankNode('x'), p, DF.namedNode('ex:o'), DF.namedNode('')) ],
    )).toBe(false);
  });

  it('should map blank nodes inside quoted triples', () => {
    const o = DF.namedNode('ex:o');
    const quoted = (s: string): RDF.BaseQuad => DF.quad(DF.quad(DF.blankNode(s), p, o), p, o);
    expect(isBijectionValid({ '_:a': '_:x' }, [ quoted('a') ], [ quoted('x') ])).toBe(true);
    expect(isBijectionValid({ '_:a': '_:y' }, [ quoted('a') ], [ quoted('x') ])).toBe(false);
  });
});

function loadIsomorphicFiles(pathDir: string, expected: boolean) {
  const subDirs: string[] = readdirSync(pathDir);
  describe(expected ? 'isomorphic datasets' : 'non-isomorphic datasets', () => {
    it.each(subDirs)(
      `%s${expected ? ' should contain isomorphic graphs' : ' should contain non-isomorphic graphs'}`,
      async(subDir: string) => {
        const pathTest = path.join(pathDir, subDir);
        const graphA = await loadGraph(path.join(pathTest, `${subDir}-1.nq`));
        const graphB = await loadGraph(path.join(pathTest, `${subDir}-2.nq`));
        expect(isomorphic(graphA, graphB)).toBe(expected);
      },
    );
  });
}

function loadGraph(file: string): Promise<RDF.Quad[]> {
  return arrayifyStream<RDF.Quad>(createReadStream(file).pipe(new StreamParser({ baseIRI: file })));
}

describe('hashValues', () => {
  it('should return an empty array for an empty hash', () => {
    expect(hashValues({})).toEqual([]);
  });

  it('should return a non-empty array for a non-empty hash', () => {
    expect(hashValues({
      0: 'aa',
      11: 'bb',
      22: 'cc',
    })).toEqual([
      'aa',
      'bb',
      'cc',
    ]);
  });
});

describe('hasValue', () => {
  it('should false for an empty hash', () => {
    expect(hasValue({}, 'aa')).toBeFalsy();
  });

  it('should false for a hash without the given value', () => {
    expect(hasValue({
      11: 'bb',
      22: 'cc',
    }, 'aa')).toBeFalsy();
  });

  it('should true for a hash with the given value', () => {
    expect(hasValue({
      0: 'aa',
      11: 'bb',
      22: 'cc',
    }, 'aa')).toBeTruthy();
  });
});

describe('getQuadsWithBlankNodes', () => {
  it('should return an empty array for an empty graph', () => {
    expect(getQuadsWithBlankNodes([])).toEqual([]);
  });

  it('should return an the correct quads for a non-empty graph', () => {
    expect(getQuadsWithBlankNodes([
      DF.quad(
        DF.namedNode('s1'),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.namedNode('s2'),
        DF.namedNode('p2'),
        DF.blankNode('o2'),
        DF.namedNode('g2'),
      ),
      DF.quad(
        DF.namedNode('s3'),
        DF.namedNode('p3'),
        DF.namedNode('o3'),
        DF.namedNode('g3'),
      ),
    ])).toEqual([
      DF.quad(
        DF.namedNode('s2'),
        DF.namedNode('p2'),
        DF.blankNode('o2'),
        DF.namedNode('g2'),
      ),
    ]);
  });

  it('should return an the correct quads for nested quads', () => {
    expect(getQuadsWithBlankNodes([
      DF.quad(
        DF.quad(
          DF.namedNode('s1'),
          DF.namedNode('p1'),
          DF.namedNode('o1'),
          DF.namedNode('g1'),
        ),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.quad(
          DF.namedNode('s2'),
          DF.namedNode('p2'),
          DF.blankNode('o2'),
          DF.namedNode('g2'),
        ),
        DF.namedNode('p2'),
        DF.namedNode('o2'),
        DF.namedNode('g2'),
      ),
      DF.quad(
        DF.quad(
          DF.namedNode('s3'),
          DF.namedNode('p3'),
          DF.quad(
            DF.namedNode('s3'),
            DF.namedNode('p3'),
            DF.blankNode('o3'),
            DF.namedNode('g3'),
          ),
          DF.namedNode('g3'),
        ),
        DF.namedNode('p3'),
        DF.namedNode('o3'),
        DF.namedNode('g3'),
      ),
    ])).toEqual([
      DF.quad(
        DF.quad(
          DF.namedNode('s2'),
          DF.namedNode('p2'),
          DF.blankNode('o2'),
          DF.namedNode('g2'),
        ),
        DF.namedNode('p2'),
        DF.namedNode('o2'),
        DF.namedNode('g2'),
      ),
      DF.quad(
        DF.quad(
          DF.namedNode('s3'),
          DF.namedNode('p3'),
          DF.quad(
            DF.namedNode('s3'),
            DF.namedNode('p3'),
            DF.blankNode('o3'),
            DF.namedNode('g3'),
          ),
          DF.namedNode('g3'),
        ),
        DF.namedNode('p3'),
        DF.namedNode('o3'),
        DF.namedNode('g3'),
      ),
    ]);
  });
});

describe('getQuadsWithoutBlankNodes', () => {
  it('should return an empty array for an empty graph', () => {
    expect(getQuadsWithoutBlankNodes([])).toEqual([]);
  });

  it('should return an the correct quads for a non-empty graph', () => {
    expect(getQuadsWithoutBlankNodes([
      DF.quad(
        DF.namedNode('s1'),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.namedNode('s2'),
        DF.namedNode('p2'),
        DF.blankNode('o2'),
        DF.namedNode('g2'),
      ),
      DF.quad(
        DF.namedNode('s3'),
        DF.namedNode('p3'),
        DF.namedNode('o3'),
        DF.namedNode('g3'),
      ),
    ])).toEqual([
      DF.quad(
        DF.namedNode('s1'),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.namedNode('s3'),
        DF.namedNode('p3'),
        DF.namedNode('o3'),
        DF.namedNode('g3'),
      ),
    ]);
  });

  it('should return an the correct quads for nested quads', () => {
    expect(getQuadsWithoutBlankNodes([
      DF.quad(
        DF.quad(
          DF.namedNode('s1'),
          DF.namedNode('p1'),
          DF.namedNode('o1'),
          DF.namedNode('g1'),
        ),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.quad(
          DF.namedNode('s2'),
          DF.namedNode('p2'),
          DF.blankNode('o2'),
          DF.namedNode('g2'),
        ),
        DF.namedNode('p2'),
        DF.namedNode('o2'),
        DF.namedNode('g2'),
      ),
      DF.quad(
        DF.quad(
          DF.namedNode('s3'),
          DF.namedNode('p3'),
          DF.quad(
            DF.namedNode('s3'),
            DF.namedNode('p3'),
            DF.blankNode('o3'),
            DF.namedNode('g3'),
          ),
          DF.namedNode('g3'),
        ),
        DF.namedNode('p3'),
        DF.namedNode('o3'),
        DF.namedNode('g3'),
      ),
    ])).toEqual([
      DF.quad(
        DF.quad(
          DF.namedNode('s1'),
          DF.namedNode('p1'),
          DF.namedNode('o1'),
          DF.namedNode('g1'),
        ),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
    ]);
  });
});

describe('termToKey and keyToTerm', () => {
  it('should convert terms to and from their keys', () => {
    const terms = [ DF.namedNode('s'), DF.quad(DF.namedNode('s'), DF.namedNode('p'), DF.literal('o')) ];
    expect(terms.map(termToKey).map(keyToTerm)).toEqual(terms);
  });
});

describe('indexGraph and deindexGraph', () => {
  const quad1 = DF.quad(DF.namedNode('s1'), DF.namedNode('p1'), DF.namedNode('o1'), DF.namedNode('g1'));
  const quad2 = DF.quad(DF.namedNode('s2'), DF.namedNode('p2'), DF.namedNode('o2'), DF.namedNode('g2'));
  const index = {
    'QN2:s1N2:p1N2:o1N2:g1': true,
    'QN2:s2N2:p2N2:o2N2:g2': true,
  };

  it('should index an empty graph', () => {
    expect(indexGraph([])).toEqual({});
  });

  it('should index a graph by quad key', () => {
    expect(indexGraph([ quad1, quad2 ])).toEqual(index);
  });

  it('should deindex an empty index', () => {
    expect(deindexGraph({})).toEqual([]);
  });

  it('should deindex to the indexed quads', () => {
    expect(deindexGraph(index)).toEqual([ quad1, quad2 ]);
  });
});

describe('uniqGraph', () => {
  it('should uniqueify for an empty graph', () => {
    expect(uniqGraph([])).toEqual([]);
  });

  it('should uniqueify for a graph with one quad', () => {
    expect(uniqGraph([
      DF.quad(
        DF.namedNode('s1'),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
    ])).toEqual([
      DF.quad(
        DF.namedNode('s1'),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
    ]);
  });

  it('should uniqueify for a graph with two unique quads', () => {
    expect(uniqGraph([
      DF.quad(
        DF.namedNode('s1'),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.namedNode('s2'),
        DF.namedNode('p2'),
        DF.namedNode('o2'),
        DF.namedNode('g2'),
      ),
      DF.quad(
        DF.namedNode('s1'),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
    ])).toEqual([
      DF.quad(
        DF.namedNode('s1'),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.namedNode('s2'),
        DF.namedNode('p2'),
        DF.namedNode('o2'),
        DF.namedNode('g2'),
      ),
    ]);
  });
});

describe('getGraphBlankNodes', () => {
  it('should return an empty array for an empty graph', () => {
    expect(getGraphBlankNodes([])).toEqual([]);
  });

  it('should return an empty array for a graph without blank nodes', () => {
    expect(getGraphBlankNodes([
      DF.quad(
        DF.namedNode('s1'),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.namedNode('s2'),
        DF.namedNode('p2'),
        DF.namedNode('o2'),
        DF.namedNode('g2'),
      ),
    ])).toEqual([]);
  });

  it('should return an non-empty array for a graph with blank nodes', () => {
    expect(getGraphBlankNodes([
      DF.quad(
        DF.namedNode('s1'),
        DF.namedNode('p1'),
        DF.blankNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.namedNode('s2'),
        DF.namedNode('p2'),
        DF.blankNode('o2'),
        DF.namedNode('g2'),
      ),
    ])).toEqual([
      DF.blankNode('o1'),
      DF.blankNode('o2'),
    ]);
  });

  it('should return an non-empty array for a graph with unique blank nodes', () => {
    expect(getGraphBlankNodes([
      DF.quad(
        DF.namedNode('s'),
        DF.namedNode('p'),
        DF.blankNode('o'),
        DF.namedNode('g'),
      ),
      DF.quad(
        DF.namedNode('s'),
        DF.namedNode('p'),
        DF.blankNode('o'),
        DF.namedNode('g'),
      ),
    ])).toEqual([
      DF.blankNode('o'),
    ]);
  });

  it('should return an empty array for a graph with nested quads without blank nodes', () => {
    expect(getGraphBlankNodes([
      DF.quad(
        DF.quad(
          DF.namedNode('s1'),
          DF.namedNode('p1'),
          DF.quad(
            DF.namedNode('s1'),
            DF.namedNode('p1'),
            DF.namedNode('o1'),
            DF.namedNode('g1'),
          ),
          DF.namedNode('g1'),
        ),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.namedNode('s2'),
        DF.namedNode('p2'),
        DF.namedNode('o2'),
        DF.namedNode('g2'),
      ),
    ])).toEqual([]);
  });

  it('should return an empty array for a graph with nested quads with blank nodes', () => {
    expect(getGraphBlankNodes([
      DF.quad(
        DF.quad(
          DF.namedNode('s1'),
          DF.namedNode('p1'),
          DF.quad(
            DF.namedNode('s1'),
            DF.namedNode('p1'),
            DF.blankNode('o'),
            DF.namedNode('g1'),
          ),
          DF.namedNode('g1'),
        ),
        DF.namedNode('p1'),
        DF.namedNode('o1'),
        DF.namedNode('g1'),
      ),
      DF.quad(
        DF.blankNode('s2'),
        DF.namedNode('p2'),
        DF.blankNode('o'),
        DF.namedNode('g2'),
      ),
    ])).toEqual([
      DF.blankNode('o'),
      DF.blankNode('s2'),
    ]);
  });
});

describe('hashTerms', () => {
  it('should create grounded hashes for a single quad with equal terms and empty hash', () => {
    expect(hashTerms([
      DF.quad(
        DF.blankNode('abc'),
        DF.blankNode('abc'),
        DF.blankNode('abc'),
      ),
    ], [
      DF.blankNode('abc'),
    ], {})).toEqual([
      {
        '_:abc': hashNumber('@self@self@selfKD'),
      },
      {
        '_:abc': hashNumber('@self@self@selfKD'),
      },
    ]);
  });

  it('should create grounded hashes for a two quads with matching bnodes and empty hash', () => {
    expect(hashTerms([
      DF.quad(
        DF.blankNode('abc'),
        DF.namedNode('def1'),
        DF.namedNode('ghi2'),
      ),
      DF.quad(
        DF.blankNode('abc'),
        DF.namedNode('def2'),
        DF.namedNode('ghi2'),
      ),
    ], [
      DF.blankNode('abc'),
    ], {})).toEqual([
      {
        '_:abc': hashNumber('@selfKN4:def1KN4:ghi2KD@selfKN4:def2KN4:ghi2KD'),
      },
      {
        '_:abc': hashNumber('@selfKN4:def1KN4:ghi2KD@selfKN4:def2KN4:ghi2KD'),
      },
    ]);
  });

  it('should create grounded hashes for a two quads with non-matching bnodes and empty hash', () => {
    expect(hashTerms([
      DF.quad(
        DF.blankNode('abc1'),
        DF.namedNode('def1'),
        DF.namedNode('ghi2'),
      ),
      DF.quad(
        DF.blankNode('abc2'),
        DF.namedNode('def2'),
        DF.namedNode('ghi2'),
      ),
    ], [
      DF.blankNode('abc1'),
    ], {})).toEqual([
      {
        '_:abc1': hashNumber('@selfKN4:def1KN4:ghi2KD'),
      },
      {
        '_:abc1': hashNumber('@selfKN4:def1KN4:ghi2KD'),
      },
    ]);
  });

  it('should create grounded hashes for a two nested quads with matching bnodes and empty hash', () => {
    expect(hashTerms([
      DF.quad(
        DF.quad(
          DF.blankNode('abc'),
          DF.namedNode('def1'),
          DF.namedNode('ghi2'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
      DF.quad(
        DF.quad(
          DF.blankNode('abc'),
          DF.namedNode('def2'),
          DF.namedNode('ghi2'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], [
      DF.blankNode('abc'),
    ], {})).toEqual([
      {
        '_:abc': hashNumber('Q@selfKN4:def1KN4:ghi2KDKN3:defKN3:ghiKDQ@selfKN4:def2KN4:ghi2KDKN3:defKN3:ghiKD'),
      },
      {
        '_:abc': hashNumber('Q@selfKN4:def1KN4:ghi2KDKN3:defKN3:ghiKDQ@selfKN4:def2KN4:ghi2KDKN3:defKN3:ghiKD'),
      },
    ]);
  });

  it('should create grounded hashes for a two nested quads with non-matching bnodes and empty hash', () => {
    expect(hashTerms([
      DF.quad(
        DF.quad(
          DF.blankNode('abc1'),
          DF.namedNode('def1'),
          DF.namedNode('ghi2'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
      DF.quad(
        DF.quad(
          DF.blankNode('abc2'),
          DF.namedNode('def2'),
          DF.namedNode('ghi2'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], [
      DF.blankNode('abc1'),
    ], {})).toEqual([
      {
        '_:abc1': hashNumber('Q@selfKN4:def1KN4:ghi2KDKN3:defKN3:ghiKD'),
      },
      {
        '_:abc1': hashNumber('Q@selfKN4:def1KN4:ghi2KDKN3:defKN3:ghiKD'),
      },
    ]);
  });
});

describe('hashTerm', () => {
  it('should return an empty hash for an unrelated quad', () => {
    expect(hashTerm(DF.namedNode('abc'), [
      DF.quad(
        DF.namedNode('def'),
        DF.namedNode('def'),
        DF.namedNode('def'),
      ),
    ], {})).toEqual([ true, hashNumber('') ]);
  });

  it('should create grounded hashes for a single quad with equal terms', () => {
    expect(hashTerm(DF.namedNode('abc'), [
      DF.quad(
        DF.namedNode('abc'),
        DF.namedNode('abc'),
        DF.namedNode('abc'),
      ),
    ], {})).toEqual([ true, hashNumber('@self@self@selfKD') ]);
  });

  it('should create grounded hashes for a single quad with different terms', () => {
    expect(hashTerm(DF.namedNode('abc'), [
      DF.quad(
        DF.namedNode('abc'),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], {})).toEqual([ true, hashNumber('@selfKN3:defKN3:ghiKD') ]);
  });

  it('should create grounded hashes for a single quad that has the a blank node that is not hashed', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.blankNode('abc'),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], {})).toEqual([ true, hashNumber('@selfKN3:defKN3:ghiKD') ]);
  });

  it('should create grounded hashes for a single quad with an external blank node', () => {
    expect(hashTerm(DF.blankNode('notinquad'), [
      DF.quad(
        DF.blankNode('abc'),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], {})).toEqual([ true, hashNumber('') ]);
  });

  it('should create ungrounded hashes for a single quad with the blank node that is not hashed but also ' +
    'has another non-hashed blank node', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.blankNode('abc'),
        DF.blankNode('def'),
        DF.namedNode('ghi'),
      ),
    ], {})).toEqual([ false, hashNumber('@self@blankKN3:ghiKD') ]);
  });

  it('should create ungrounded hashes for a two quads with the same blank node that is not hashed but also ' +
    'has another non-hashed blank node', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.blankNode('abc'),
        DF.blankNode('def1'),
        DF.namedNode('ghi1'),
      ),
      DF.quad(
        DF.blankNode('abc'),
        DF.blankNode('def2'),
        DF.namedNode('ghi2'),
      ),
    ], {})).toEqual([ false, hashNumber('@self@blankKN4:ghi1KD@self@blankKN4:ghi2KD') ]);
  });

  it('should create ungrounded hashes for a two quads, one with the same blank node, and one with another ' +
    'that is not hashed but also has another non-hashed blank node', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.blankNode('abc'),
        DF.blankNode('def1'),
        DF.namedNode('ghi1'),
      ),
      DF.quad(
        DF.blankNode('other'),
        DF.blankNode('def2'),
        DF.namedNode('ghi2'),
      ),
    ], {})).toEqual([ false, hashNumber('@self@blankKN4:ghi1KD') ]);
  });

  it('should create grounded hashes for a single quad with the blank node that is not hashed but also ' +
    'has another hashed blank node', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.blankNode('abc'),
        DF.blankNode('def'),
        DF.namedNode('ghi'),
      ),
    ], { '_:def': 123 })).toEqual([ true, hashNumber('@self#123;KN3:ghiKD') ]);
  });

  it('should create grounded hashes for a single quad2 with the blank node that is not hashed but also ' +
    'has another hashed blank node', () => {
    expect(hashTerm(DF.blankNode('def'), [
      DF.quad(
        DF.blankNode('abc'),
        DF.blankNode('def'),
        DF.namedNode('ghi'),
      ),
    ], { '_:abc': 123 })).toEqual([ true, hashNumber('#123;@selfKN3:ghiKD') ]);
  });

  it('should return an empty hash for an unrelated nested quad', () => {
    expect(hashTerm(DF.namedNode('abc'), [
      DF.quad(
        DF.quad(
          DF.namedNode('def'),
          DF.namedNode('def'),
          DF.namedNode('def'),
        ),
        DF.namedNode('def'),
        DF.namedNode('def'),
      ),
    ], {})).toEqual([ true, hashNumber('') ]);
  });

  it('should create grounded hashes for a single nested quad with equal terms', () => {
    expect(hashTerm(DF.namedNode('abc'), [
      DF.quad(
        DF.quad(
          DF.namedNode('abc'),
          DF.namedNode('abc'),
          DF.namedNode('abc'),
        ),
        DF.namedNode('abc'),
        DF.namedNode('abc'),
      ),
    ], {})).toEqual([ true, hashNumber('Q@self@self@selfKD@self@selfKD') ]);
  });

  it('should create grounded hashes for a single nested quad with different terms', () => {
    expect(hashTerm(DF.namedNode('abc'), [
      DF.quad(
        DF.quad(
          DF.namedNode('abc'),
          DF.namedNode('def'),
          DF.namedNode('ghi'),
        ),
        DF.namedNode('abc'),
        DF.namedNode('abc'),
      ),
    ], {})).toEqual([ true, hashNumber('Q@selfKN3:defKN3:ghiKD@self@selfKD') ]);
  });

  it('should create grounded hashes for a single nested quad that has the blank node that is not hashed', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.quad(
          DF.blankNode('abc'),
          DF.namedNode('def'),
          DF.namedNode('ghi'),
        ),
        DF.blankNode('abc'),
        DF.blankNode('abc'),
      ),
    ], {})).toEqual([ true, hashNumber('Q@selfKN3:defKN3:ghiKD@self@selfKD') ]);
  });

  it('should create grounded hashes for single nested quad where blank node in nested is not hashed', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.quad(
          DF.blankNode('abc'),
          DF.namedNode('def'),
          DF.namedNode('ghi'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], {})).toEqual([ true, hashNumber('Q@selfKN3:defKN3:ghiKDKN3:defKN3:ghiKD') ]);
  });

  it('should create ungrounded hashes for a single nested quad with the blank node that is not hashed but also ' +
    'has another non-hashed blank node', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.quad(
          DF.blankNode('abc'),
          DF.blankNode('def'),
          DF.namedNode('ghi'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], {})).toEqual([ false, hashNumber('Q@self@blankKN3:ghiKDKN3:defKN3:ghiKD') ]);
  });

  it('should create ungrounded hashes for a two nested quads with the same blank node that is not hashed but also ' +
    'has another non-hashed blank node', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.quad(
          DF.blankNode('abc'),
          DF.blankNode('def1'),
          DF.namedNode('ghi1'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
      DF.quad(
        DF.quad(
          DF.blankNode('abc'),
          DF.blankNode('def2'),
          DF.namedNode('ghi2'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], {})).toEqual([
      false,
      hashNumber('Q@self@blankKN4:ghi1KDKN3:defKN3:ghiKDQ@self@blankKN4:ghi2KDKN3:defKN3:ghiKD'),
    ]);
  });

  it('should create ungrounded hashes for a two nested quads, one with the same blank node, and one with another ' +
    'that is not hashed but also has another non-hashed blank node', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.quad(
          DF.blankNode('abc'),
          DF.blankNode('def1'),
          DF.namedNode('ghi1'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
      DF.quad(
        DF.quad(
          DF.blankNode('other'),
          DF.blankNode('def2'),
          DF.namedNode('ghi2'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], {})).toEqual([ false, hashNumber('Q@self@blankKN4:ghi1KDKN3:defKN3:ghiKD') ]);
  });

  it('should create grounded hashes for a single nested quad with the blank node that is not hashed but also ' +
    'has another hashed blank node', () => {
    expect(hashTerm(DF.blankNode('abc'), [
      DF.quad(
        DF.quad(
          DF.blankNode('abc'),
          DF.blankNode('def'),
          DF.namedNode('ghi'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], { '_:def': 123 })).toEqual([ true, hashNumber('Q@self#123;KN3:ghiKDKN3:defKN3:ghiKD') ]);
  });

  it('should create grounded hashes for a single nested quad2 with the blank node that is not hashed but also ' +
    'has another hashed blank node', () => {
    expect(hashTerm(DF.blankNode('def'), [
      DF.quad(
        DF.quad(
          DF.blankNode('abc'),
          DF.blankNode('def'),
          DF.namedNode('ghi'),
        ),
        DF.namedNode('def'),
        DF.namedNode('ghi'),
      ),
    ], { '_:abc': 123 })).toEqual([ true, hashNumber('Q#123;@selfKN3:ghiKDKN3:defKN3:ghiKD') ]);
  });
});

describe('hashNumber', () => {
  it('should create hashes', () => {
    expect(hashNumber('aaa')).toBe(3033554871);
  });
});

describe('quadToSignature', () => {
  it('should concat calls to termToSignature for all terms', () => {
    expect(quadToSignature(DF.quad(
      DF.namedNode('abc'),
      DF.namedNode('pred'),
      DF.blankNode('abc'),
      DF.defaultGraph(),
    ), { '_:abc': 123 }, DF.namedNode('abc'))).toBe('@selfKN4:pred#123;KD');
  });
});

describe('termToSignature', () => {
  it('should be @self for equal terms', () => {
    expect(termToSignature(DF.namedNode('abc'), {}, DF.namedNode('abc'))).toBe('@self');
  });

  it('should be @self for equal blank terms', () => {
    expect(termToSignature(DF.blankNode('abc'), {}, DF.blankNode('abc'))).toBe('@self');
  });

  it('should be the node string for non-equal non-blank terms', () => {
    expect(termToSignature(DF.namedNode('abc'), {}, DF.namedNode('def'))).toBe('KN3:abc');
  });

  it('should be @blank for non-equal blank terms that are not hashed yet', () => {
    expect(termToSignature(DF.blankNode('abc'), {}, DF.blankNode('def'))).toBe('@blank');
  });

  it('should be the hash for non-equal blank terms that are hashed yet', () => {
    expect(termToSignature(DF.blankNode('abc'), { '_:abc': 123 }, DF.blankNode('def')))
      .toBe('#123;');
  });

  it('should be @self for equal quads', () => {
    expect(termToSignature(DF.quad(
      DF.namedNode('s'),
      DF.namedNode('p'),
      DF.blankNode('abc'),
      DF.namedNode('g'),
    ), {}, DF.quad(
      DF.namedNode('s'),
      DF.namedNode('p'),
      DF.blankNode('abc'),
      DF.namedNode('g'),
    ))).toBe('@self');
  });

  it('should be the node string for non-equal quads with no blank nodes', () => {
    expect(termToSignature(DF.quad(
      DF.namedNode('s'),
      DF.namedNode('p'),
      DF.namedNode('o'),
      DF.namedNode('g'),
    ), {}, DF.quad(
      DF.namedNode('s2'),
      DF.namedNode('p2'),
      DF.namedNode('o2'),
      DF.namedNode('g2'),
    ))).toBe('QKN1:sKN1:pKN1:oKN1:g');
  });

  it('should contain @blank for non-equal quads with blank nodes that are not hashed yet', () => {
    expect(termToSignature(DF.quad(
      DF.namedNode('s'),
      DF.namedNode('p'),
      DF.blankNode('abc'),
      DF.namedNode('g'),
    ), {}, DF.quad(
      DF.namedNode('s2'),
      DF.namedNode('p2'),
      DF.namedNode('o2'),
      DF.namedNode('g2'),
    ))).toBe('QKN1:sKN1:p@blankKN1:g');
  });

  it('should contain be the hash for non-equal quads with blank nodes that are hashed yet', () => {
    expect(termToSignature(DF.quad(
      DF.namedNode('s'),
      DF.namedNode('p'),
      DF.blankNode('abc'),
      DF.namedNode('g'),
    ), { '_:abc': 123 }, DF.quad(
      DF.namedNode('s2'),
      DF.namedNode('p2'),
      DF.namedNode('o2'),
      DF.namedNode('g2'),
    ))).toBe('QKN1:sKN1:p#123;KN1:g');
  });
});

describe('isTermGrounded', () => {
  it('should be true for Named Nodes', () => {
    expect(isTermGrounded(DF.namedNode('abc'), {})).toBeTruthy();
  });

  it('should be true for Literals', () => {
    expect(isTermGrounded(DF.literal('abc'), {})).toBeTruthy();
  });

  it('should be true for Variables', () => {
    expect(isTermGrounded(DF.variable('abc'), {})).toBeTruthy();
  });

  it('should be true for Default Graphs', () => {
    expect(isTermGrounded(DF.defaultGraph(), {})).toBeTruthy();
  });

  it('should be false for blank nodes that are not included in the hash', () => {
    expect(isTermGrounded(DF.blankNode('abc'), { xyz: 123 })).toBeFalsy();
  });

  it('should be true for blank nodes that are included in the hash', () => {
    expect(isTermGrounded(DF.blankNode('abc'), { '_:abc': 123 })).toBeTruthy();
  });

  it('should be true for nested quads without blank nodes', () => {
    expect(isTermGrounded(DF.quad(
      DF.quad(
        DF.namedNode('s'),
        DF.namedNode('p'),
        DF.namedNode('o'),
        DF.namedNode('g'),
      ),
      DF.namedNode('p'),
      DF.namedNode('o'),
      DF.namedNode('g'),
    ), {})).toBeTruthy();
  });

  it('should be false for nested quads with a blank node not included in the hash', () => {
    expect(isTermGrounded(DF.quad(
      DF.quad(
        DF.namedNode('s'),
        DF.namedNode('p'),
        DF.blankNode('abc'),
        DF.namedNode('g'),
      ),
      DF.namedNode('p'),
      DF.namedNode('o'),
      DF.namedNode('g'),
    ), { xyz: 123 })).toBeFalsy();
  });

  it('should be false for nested quads with multiple blank nodes not included in the hash', () => {
    expect(isTermGrounded(DF.quad(
      DF.quad(
        DF.namedNode('s'),
        DF.namedNode('p'),
        DF.blankNode('abc'),
        DF.namedNode('g'),
      ),
      DF.namedNode('p'),
      DF.blankNode('def'),
      DF.namedNode('g'),
    ), { xyz: 123 })).toBeFalsy();
  });

  it('should be true for nested quads with a blank node included in the hash', () => {
    expect(isTermGrounded(DF.quad(
      DF.quad(
        DF.namedNode('s'),
        DF.namedNode('p'),
        DF.blankNode('abc'),
        DF.namedNode('g'),
      ),
      DF.namedNode('p'),
      DF.namedNode('o'),
      DF.namedNode('g'),
    ), { '_:abc': 123 })).toBeTruthy();
  });

  it('should be true for nested quads with multiple blank nodes included in the hash', () => {
    expect(isTermGrounded(DF.quad(
      DF.quad(
        DF.namedNode('s'),
        DF.namedNode('p'),
        DF.blankNode('abc'),
        DF.namedNode('g'),
      ),
      DF.namedNode('p'),
      DF.blankNode('def'),
      DF.namedNode('g'),
    ), { '_:abc': 123, '_:def': 123 })).toBeTruthy();
  });

  it('should be false for nested quads with multiple nested blank nodes not included in the hash', () => {
    expect(isTermGrounded(DF.quad(
      DF.quad(
        DF.namedNode('s'),
        DF.namedNode('p'),
        DF.blankNode('abc'),
        DF.blankNode('def'),
      ),
      DF.namedNode('p'),
      DF.namedNode('o'),
      DF.namedNode('g'),
    ), { '_:abc': 123 })).toBeFalsy();
  });

  it('should be true for nested quads with multiple nested blank nodes included in the hash', () => {
    expect(isTermGrounded(DF.quad(
      DF.quad(
        DF.namedNode('s'),
        DF.namedNode('p'),
        DF.blankNode('abc'),
        DF.blankNode('def'),
      ),
      DF.namedNode('p'),
      DF.namedNode('o'),
      DF.namedNode('g'),
    ), { '_:abc': 123, '_:def': 123 })).toBeTruthy();
  });
});
