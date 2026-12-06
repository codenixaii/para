import { handlePreflight, sendJson } from '../lib/http.js';

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  sendJson(res, 200, {
    ok: true,
    service: 'PARA by CODENIX',
    model: 'nvidia/nemotron-3-ultra-550b-a55b',
    nvidia_configured: Boolean(process.env.NVIDIA_API),
    composio_configured: Boolean(process.env.COMPOSIO_API),
    timestamp_utc: new Date().toISOString()
  });
}
