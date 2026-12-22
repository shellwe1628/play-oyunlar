/**
 * Fingerprints of the shafts as they were before power-ups existed (FNV-1a over the track as JSON),
 * taken with the generator of that build. A seed is a promise: these never change.
 */
export const SHAFTS: Readonly<Record<string, string>> = {
  'endless 1': 'e3e52262',
  'dive 1': 'd53cd685',
  'endless 7': 'ab973b99',
  'dive 7': 'cd6c923c',
  'endless 42': '8360744a',
  'dive 42': '99e7e8bf',
  'endless 1234': 'd12c7c42',
  'dive 1234': '8f05bb30',
  'endless 987654321': '0e89a78c',
  'dive 987654321': '7fa0204e',
  'endless 2147483646': 'fad4a915',
  'dive 2147483646': '112388b5',
  'daily 2026-11-17': 'd35e18ec',
  'daily 2026-12-22': '6a44fc51',
  'daily 2027-02-28': '55fdbb88',
};

/** Levels 1 to 50. */
export const LEVELS = (
  '9a785886 fb5e9187 71ab1041 4f514524 ea19dc09 546ad16f c22d5376 558d3509 4921b3a8 f1665016 ' +
  '2e385307 04d691d1 afa4442a 180ce20c 85f16541 9666dce9 bfc9f219 26649870 5d46910e f2223bf9 ' +
  'e8cdd408 50b149df 3ec639d0 c8cea715 15b6f15a 8b544477 df700ff6 022b37db 6e70d9d1 43cfcdb8 ' +
  'c68739ed 03635293 f357c964 4187da07 326419d7 aa403d44 a67b5d6c a5a8e74c ae61db54 7bf5f0af ' +
  'f639b8cd 35fb3edc 851e6ac0 3e70dade e3f71cdd 54533192 253b32ac 5d6d32e3 11d9e982 dabba519'
).split(' ');
