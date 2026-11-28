---
name: verify
description: Use before saying work is done, fixed, passing or working, and before committing or handing over. Run the check that proves the claim, read its output, then state the result with evidence.
license: MIT (adapted from obra/superpowers, see the note at the end)
---

# Verify before you claim

No claim of done, fixed or passing without fresh evidence from this turn.

1. Name the check that proves the claim: the test suite, the build, a run of the app, a reproduction of the bug.
2. Run it now, in full. An earlier run, a partial run or another agent's report does not count.
3. Read the whole output: exit code, failure count, warnings that matter.
4. Only then state the result, and quote the line that shows it ("12 passed, 0 failed", "Finished in 14s").
5. Could not run it? Say "not verified" and what is left to check.

Signs you are about to skip it: words like "should work", "probably", "looks right", relief that a task is over,
or trusting a summary instead of the output.

| Claim | Needs | Not enough |
|-------|-------|------------|
| Tests pass | test run showing 0 failures | "should pass", an old run |
| Build works | build exits 0 | lint or tests passing |
| Bug fixed | the original symptom checked again | code changed, assumed fixed |
| Agent finished | the diff or files checked yourself | the agent's own report |
| All parts done | each part of the request ticked off | tests pass |

---
Adapted from the verification-before-completion skill in obra/superpowers
(https://github.com/obra/superpowers).

MIT License

Copyright (c) 2025 Jesse Vincent

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
