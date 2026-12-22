'use strict';
// The suite's own selector (test/run.js): which files a run is about. Only the words the user typed are
// selectors - the node binary and the suite's own path are not - because a selector set that is never empty by
// accident skips nearly every sub-test and still says "checks passed".
const path = require('path');

/** The selectors of a run: the arguments the user typed, without the flags. */
function selectorsFrom(argv) {
    return argv.slice(2).filter((a) => !a.startsWith('-')).map((w) => path.basename(w));
}

/** The selectors that matched no file of the run. */
function unmatched(selectors, ran) {
    return selectors.filter((w) => !ran.some((name) => name.includes(w)));
}

module.exports = { selectorsFrom, unmatched };
