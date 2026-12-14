import request, { type Response } from 'supertest';
import { z } from 'zod';

import { uniqueIp } from './auth-client.js';
import { type HttpApp } from './test-app.js';

export interface GraphqlCall {
  readonly query: string;
  readonly variables?: Record<string, unknown>;
  readonly token?: string;
  /** Replaces the default unique public `Fly-Client-IP`, e.g. to replay proxy header shapes. */
  readonly headers?: Readonly<Record<string, string>>;
}

const graphqlErrorSchema = z.object({
  message: z.string(),
  extensions: z.object({ code: z.string() }).loose(),
});

/** `{ data, errors }`; `data` stays unknown until a test parses the part it needs. */
export const graphqlResponseSchema = z.object({
  data: z.unknown().optional(),
  errors: z.array(graphqlErrorSchema).optional(),
});

export type GraphqlResponse = z.infer<typeof graphqlResponseSchema>;

/** `POST /graphql` as JSON, which Apollo's CSRF prevention accepts. */
export function graphqlRequest(app: HttpApp, call: GraphqlCall): request.Test {
  const test = request(app.getHttpServer())
    .post('/graphql')
    .set(call.headers ?? { 'Fly-Client-IP': uniqueIp() })
    .set('Content-Type', 'application/json');
  return call.token === undefined ? test : test.set('Authorization', `Bearer ${call.token}`);
}

export async function graphql(app: HttpApp, call: GraphqlCall): Promise<GraphqlResponse> {
  const response: Response = await graphqlRequest(app, call).send({
    query: call.query,
    variables: call.variables ?? {},
  });
  return graphqlResponseSchema.parse(response.body);
}

/** The codes of every error in the response, in order. */
export function errorCodes(response: GraphqlResponse): readonly string[] {
  return (response.errors ?? []).map((error) => error.extensions.code);
}
