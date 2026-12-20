// Demo GraphQL server for the playgrounds. Anyone can run it, with no other project and no credentials:
//
//   npm run playground:server          # http://localhost:4000/graphql (PORT=... to change)
//
// - HTTP POST /graphql: queries and mutations, with CORS open, so the endpoint input can also call it directly.
// - Websocket /graphql: both subscription protocols on one path, picked by the subprotocol the client asks for
//   (`graphql-transport-ws` = graphql-ws, `graphql-ws` = the legacy subscriptions-transport-ws).
// - `requestHeaders` returns the names (never the values) of the headers or connection params the server got,
//   to check what the explorer sends.
// - REST, for REST tabs (EXP-18): GET and POST /rest/books (JSON), and /rest/echo (any method), which answers with
//   the method, query, header names, content type and body size it received.
//
// Everything is in memory and resets when the server restarts. Uses only the root dev dependencies.
import { EventEmitter, on } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

// CommonJS on purpose: subscriptions-transport-ws loads `graphql` through require, and the schema must come from
// the same copy ("Cannot use GraphQLSchema from another module or realm").
const require = createRequire(import.meta.url);
const { buildSchema, execute, graphql, subscribe } = require('graphql');
const { useServer } = require('graphql-ws/use/ws');
const { SubscriptionServer } = require('subscriptions-transport-ws');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT ?? 4000);

const schema = buildSchema(`
  """A book in the demo library."""
  type Book {
    id: ID!
    title: String!
    author: String!
    year: Int
    tags: [String!]!
    legacyCode: String @deprecated(reason: "Use \`id\`.")
  }

  input NewBook {
    title: String!
    author: String!
    year: Int
    tags: [String!]
  }

  enum BookSort {
    TITLE
    YEAR
  }

  type Query {
    """Says hello. Try it with and without the \`name\` argument."""
    hello(name: String = "world"): String!
    """Books whose title or author contains \`search\` (case-insensitive)."""
    books(search: String, sort: BookSort = TITLE, first: Int = 10): [Book!]!
    book(id: ID!): Book
    """
    Names (not values) of the HTTP headers or websocket connection params this server received.
    Use it to check which headers the explorer sends.
    """
    requestHeaders: [String!]!
  }

  type Mutation {
    """Adds a book and notifies \`bookAdded\` subscribers."""
    addBook(input: NewBook!): Book!
  }

  type Subscription {
    """Counts down from \`from\` to 0, one number per second."""
    countdown(from: Int = 5): Int!
    """Every book added with \`addBook\`."""
    bookAdded: Book!
  }
`);

const books = [
  { id: '1', title: 'The Pragmatic Programmer', author: 'Andrew Hunt', year: 1999, tags: ['craft'] },
  {
    id: '2',
    title: 'Structure and Interpretation of Computer Programs',
    author: 'Harold Abelson',
    year: 1985,
    tags: ['lisp'],
  },
  { id: '3', title: 'Refactoring', author: 'Martin Fowler', year: 1999, tags: ['craft', 'design'] },
  { id: '4', title: 'Designing Data-Intensive Applications', author: 'Martin Kleppmann', year: 2017, tags: ['data'] },
];
const events = new EventEmitter();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Field resolvers for buildSchema: query and mutation fields get (args, context); subscription fields return an
// async iterable of `{ fieldName: value }` payloads.
const rootValue = {
  hello: ({ name }) => `Hello, ${name}!`,
  books: ({ search, sort, first }) => {
    const needle = search?.toLowerCase();
    return books
      .filter(b => !needle || b.title.toLowerCase().includes(needle) || b.author.toLowerCase().includes(needle))
      .sort((a, b) => (sort === 'YEAR' ? (a.year ?? 0) - (b.year ?? 0) : a.title.localeCompare(b.title)))
      .slice(0, Math.max(0, first));
  },
  book: ({ id }) => books.find(b => b.id === id) ?? null,
  requestHeaders: (_args, context) => context.headerNames,
  addBook: ({ input }) => {
    const book = { id: String(books.length + 1), tags: [], ...input };
    books.push(book);
    events.emit('bookAdded', book);
    return book;
  },
  countdown: async function* ({ from }) {
    for (let i = from; i >= 0; i--) {
      yield { countdown: i };
      if (i > 0) await sleep(1000);
    }
  },
  bookAdded: async function* () {
    // `on` stops listening when the client unsubscribes (the iterator is returned).
    for await (const [book] of on(events, 'bookAdded')) yield { bookAdded: book };
  },
};

const headerNames = headers =>
  Object.keys(headers ?? {})
    .map(name => name.toLowerCase())
    .sort();

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

let requestCount = 0;

/** The demo REST API. Never echoes header values, only names. */
async function rest(req, res) {
  const url = new URL(req.url, 'http://localhost');
  res.setHeader('x-request-id', `demo-${++requestCount}`);
  const raw = await readBody(req);
  if (url.pathname === '/rest/books' && req.method === 'GET') {
    const search = (url.searchParams.get('search') ?? '').toLowerCase();
    return send(
      res,
      200,
      books.filter(b => !search || `${b.title} ${b.author}`.toLowerCase().includes(search)),
    );
  }
  if (url.pathname === '/rest/books' && req.method === 'POST') {
    let input;
    try {
      input = JSON.parse(raw.toString('utf8'));
    } catch {
      return send(res, 400, { error: 'Body must be JSON: { "title": "...", "author": "..." }' });
    }
    if (!input?.title || !input?.author) return send(res, 422, { error: '`title` and `author` are required.' });
    return send(res, 201, rootValue.addBook({ input: { title: String(input.title), author: String(input.author) } }));
  }
  if (url.pathname === '/rest/echo') {
    return send(res, 200, {
      method: req.method,
      query: Object.fromEntries(url.searchParams),
      headerNames: headerNames(req.headers),
      contentType: req.headers['content-type'] ?? null,
      bodyBytes: raw.length,
    });
  }
  return send(res, 404, { error: 'Use /rest/books or /rest/echo' });
}

const server = createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('access-control-expose-headers', 'x-request-id');
  res.setHeader('access-control-allow-headers', req.headers['access-control-request-headers'] ?? 'content-type');
  res.setHeader('access-control-max-age', '600');

  if (req.method === 'OPTIONS') return res.writeHead(204).end();
  if (req.url?.startsWith('/rest/')) return rest(req, res);
  if (req.url?.split('?')[0] !== '/graphql') return send(res, 404, { errors: [{ message: 'Use /graphql' }] });
  if (req.method !== 'POST') return send(res, 405, { errors: [{ message: 'Use POST' }] });

  let body;
  try {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    body = JSON.parse(raw);
  } catch {
    return send(res, 400, { errors: [{ message: 'Body must be JSON: { "query": "..." }' }] });
  }

  const result = await graphql({
    schema,
    source: body.query ?? '',
    rootValue,
    contextValue: { headerNames: headerNames(req.headers) },
    variableValues: body.variables,
    operationName: body.operationName,
  });
  send(res, 200, result);
});

const modern = new WebSocketServer({ noServer: true });
const legacy = new WebSocketServer({ noServer: true });
useServer(
  {
    schema,
    roots: { query: rootValue, mutation: rootValue, subscription: rootValue },
    context: ctx => ({ headerNames: headerNames(ctx.connectionParams) }),
  },
  modern,
);
SubscriptionServer.create(
  {
    schema,
    execute,
    subscribe,
    rootValue,
    // The returned object is the context for every operation on this connection.
    onConnect: params => ({ headerNames: headerNames(params) }),
  },
  legacy,
);

server.on('upgrade', (req, socket, head) => {
  if (req.url?.split('?')[0] !== '/graphql') return socket.destroy();
  const protocols = String(req.headers['sec-websocket-protocol'] ?? '');
  const wss = protocols.includes('graphql-transport-ws') ? modern : legacy;
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});

server.listen(PORT, () => {
  const { port } = server.address();
  console.log(`Demo GraphQL server: http://localhost:${port}/graphql (both websocket protocols on the same path)`);
});
