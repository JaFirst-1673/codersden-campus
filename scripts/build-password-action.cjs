const webpack = require('webpack');
const fs = require('node:fs');
const path = require('node:path');

// Keep account recovery independent of the LMS session, router and analytics.
webpack({
  mode: 'production',
  entry: './src/passwordAction/index.js',
  output: {path: path.resolve('build'), filename: 'password-action.js'},
}, (err, stats) => {
  if (err || stats.hasErrors()) throw err || new Error(stats.toString({all:false, errors:true}));
  for (const ext of ['html','css']) {
    fs.copyFileSync('src/passwordAction/page.' + ext, 'build/password-action.' + ext);
  }
});
