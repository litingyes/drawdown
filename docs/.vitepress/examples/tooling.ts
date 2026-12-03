import { dedent } from "../lib/text.ts";

export const FORMAT_SAMPLE = {
  before: 'graph"Messy"{a:service"API";b:database"DB"\na->b:"read"}',
  after: dedent(`
    graph "Messy" {
      a: service "API"
      b: database "DB"
      a -> b: "read"
    }
  `),
};

export const CST_SAMPLE = dedent(`
  graph "CST" {
    // a comment survives
    a: service "API";

    b: database "DB"
    a -> b
  }
`);
