"use strict";
/* CORS support for the Revise Desk APIs.
   The bundled native apps call https://revisedesk.vercel.app/api/* from their
   local app origin (http://127.0.0.1:... or https://appassets.androidplatform.net),
   so every API endpoint allows those cross-origin requests and answers preflights. */
module.exports = function applyCors(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    if (typeof res.status === "function") res.status(204);
    res.setHeader("Content-Length", "0");
    res.end();
    return true;
  }
  return false;
};
