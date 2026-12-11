/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS preload script */
// Lets CLI scripts (seed, worker) import modules marked "server-only" outside the Next.js bundler.
const Module = require("module");
const orig = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === "server-only") return require.resolve("./server-only-empty.cjs");
  return orig.call(this, request, ...rest);
};
