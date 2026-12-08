/** Only requests addressed to this machine are served: blocks DNS-rebinding from web pages. */
export function localHost(host: string | undefined, port: number): boolean {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}
