// The light word filter for text players write themselves (star packs, and later player titles). It
// stops slurs and hate speech only: ordinary swearing is fine, and several stars have some in their names.
import { DataSet, englishDataset, englishRecommendedTransformers, pattern, RegExpMatcher } from "obscenity";

/** The words we take from obscenity's list, which is mostly swearing we allow. */
const FROM_LIST = new Set(["abeed", "africoon", "arabush", "boonga", "chingchong", "chink", "fag", "kike", "nigger", "retard", "tranny"]);

const words = new DataSet<{ originalWord: string }>()
  .addAll(englishDataset)
  .removePhrasesIf((p) => !FROM_LIST.has(p.metadata?.originalWord ?? ""))
  .addPhrase((p) => p.setMetadata({ originalWord: "dyke" }).addPattern(pattern`|dyke`))
  .addPhrase((p) => p.setMetadata({ originalWord: "innocent" }).addWhitelistedTerm("retardant").addWhitelistedTerm("chink in the"))
  .addPhrase((p) => p.setMetadata({ originalWord: "gook" }).addPattern(pattern`|gook`))
  .addPhrase((p) => p.setMetadata({ originalWord: "spic" }).addPattern(pattern`|spic|`).addPattern(pattern`|spics|`))
  .addPhrase((p) => p.setMetadata({ originalWord: "wetback" }).addPattern(pattern`wetback`))
  .addPhrase((p) => p.setMetadata({ originalWord: "paki" }).addPattern(pattern`|paki|`).addPattern(pattern`|pakis|`))
  .addPhrase((p) => p.setMetadata({ originalWord: "nazi salutes" }).addPattern(pattern`sieg heil`).addPattern(pattern`siegheil`).addPattern(pattern`heil hitler`));

const matcher = new RegExpMatcher({ ...words.build(), ...englishRecommendedTransformers });

/** Joins letters written apart, "s o" or "s.o.", so spelling a word out doesn't get it through. */
const joinSpelledOut = (s: string) => s.replace(/(?<![\p{L}\p{N}])[\p{L}\p{N}@$!](?:[\s._*-]+[\p{L}\p{N}@$!](?![\p{L}\p{N}])){2,}/gu, (run) => run.replace(/[\s._*-]+/g, ""));

/** Whether the text may be shown. Sees through accents, l33t spelling, repeated letters and letters spaced apart. */
export function wordsAllowed(text: string): boolean {
  const plain = text.normalize("NFKD").replace(/\p{M}+/gu, "");
  return !matcher.hasMatch(plain) && !matcher.hasMatch(joinSpelledOut(plain));
}
