// Local web server with its own room service at /peer, for testing.
import express from 'express';
import { ExpressPeerServer } from 'peer';
import { fileURLToPath } from 'node:url';

export function serve(port = 8080) {
  const app = express();
  const server = app.listen(port);
  app.use('/peer', ExpressPeerServer(server));
  app.use(express.static(fileURLToPath(new URL('..', import.meta.url))));
  return server;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  serve();
  console.log('Open http://localhost:8080');
}
