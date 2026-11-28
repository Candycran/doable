# Approved local fonts

Fredoka (variable width and weight) and Plus Jakarta Sans (variable weight) were
obtained from the official Google Fonts repository. provenance.json records the
exact source revision, download URLs and SHA-256 hashes. Both OFL notices are retained.

Phase 04 must register these local files using expo-font before rendering UI, verify
the actual weights and Fredoka's default width, and test offline rendering. Variable
fonts are for the web target; native packaging is outside the current release scope.
No CDN font requests or substituted typefaces are permitted in production. Files
are supplied locally now; runtime font loading is not implemented by the blank scaffold.
