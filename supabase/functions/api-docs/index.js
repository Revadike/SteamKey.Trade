import { serveHttp } from '../_helpers/edge.js';
import { getOpenApiSpec } from '../_helpers/openapi.js';

const apiDocs = async (req) => {
  const spec = await getOpenApiSpec(req);

  return new Response(JSON.stringify(spec), {
    headers: {
      'content-type': 'application/json',
      'cache-control': 'public, max-age=300'
    }
  });
};

serveHttp(apiDocs, { methods: ['GET'] });
