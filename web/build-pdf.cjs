'use strict';

const fs = require('node:fs');
const path = require('node:path');
const webpack = require('webpack');

const root = path.resolve(__dirname, '..');
const output = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'assets');
const pdfPackage = require(path.join(root, 'node_modules', 'html2pdf.js', 'package.json'));

webpack({
  mode: 'development',
  entry: path.join(root, 'node_modules', 'html2pdf.js', 'src', 'index.js'),
  output: {
    path: output,
    filename: 'html2pdf.bundle.min.js',
    library: {name: 'html2pdf', type: 'umd', export: 'default', umdNamedDefine: true},
    chunkFormat: false
  },
  target: 'web',
  devtool: false,
  optimization: {minimize: true},
  plugins: [
    new webpack.optimize.LimitChunkCountPlugin({maxChunks: 1}),
    new webpack.BannerPlugin(`html2pdf.js v${pdfPackage.version}\nReleased under the MIT License.`)
  ]
}, (error, stats) => {
  if (error || stats.hasErrors()) {
    console.error(error || stats.toString({all: false, errors: true, errorDetails: true}));
    process.exitCode = 1;
    return;
  }
  const license = path.join(output, 'html2pdf.bundle.min.js.LICENSE.txt');
  const pdfLicense = fs.readFileSync(path.join(root, 'node_modules', 'html2pdf.js', 'LICENSE'), 'utf8');
  fs.writeFileSync(license, `${fs.readFileSync(license, 'utf8')}\nhtml2pdf.js license:\n${pdfLicense}`.replace(/[ \t]+$/gm, ''));
  console.log(stats.toString({all: false, assets: true, warnings: true}));
});
