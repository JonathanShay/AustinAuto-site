# Third-party code in docs/faust

| Files | Project | Licence | Source |
|---|---|---|---|
| `_runtime/faustwasm/` | @grame/faustwasm 0.15.7 | LGPL (see COPYING-faustwasm.txt) | https://github.com/grame-cncm/faustwasm |
| `*/index.js` (plugin loaders) | @shren/faust2wam 0.0.16, generated; import paths changed to point at `_runtime` | LGPL-3.0 | https://github.com/webaudiomodules/faust2wam |
| `_runtime/sdk/` | @webaudiomodules/sdk | MIT | https://github.com/webaudiomodules/sdk |
| `_runtime/sdk-parammgr/` | @webaudiomodules/sdk-parammgr | MIT (LICENSE-sdk-parammgr.txt) | https://github.com/webaudiomodules/sdk-parammgr |

The LGPL files are shipped unmodified apart from the import paths noted above, as separate files loaded at
run time. The full LGPL-3.0 text is at https://www.gnu.org/licenses/lgpl-3.0.txt and the GPL-3.0 text it
builds on at https://www.gnu.org/licenses/gpl-3.0.txt.

The compiled DSP (`*/dsp-module.wasm`, `*/mixer-module.wasm`) is generated from Austin Auto's own Faust
sources in dsp/faust using the Faust standard libraries, whose functions used here are licensed STK-4.3,
MIT, or LGPL with GRAME's exception that leaves the licence of compiled code to the author.
