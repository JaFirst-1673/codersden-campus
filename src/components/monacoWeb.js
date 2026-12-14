// Only the web playground uses these grammars and language services.
import 'monaco-editor/esm/vs/basic-languages/html/html.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/css/css.contribution.js';
import 'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js';
import * as css from 'monaco-editor/esm/vs/language/css/monaco.contribution.js';
import * as html from 'monaco-editor/esm/vs/language/html/monaco.contribution.js';
import * as typescript from 'monaco-editor/esm/vs/language/typescript/monaco.contribution.js';
import { monaco } from './monacoSetup';

Object.assign(monaco.languages, { css, html, typescript });
