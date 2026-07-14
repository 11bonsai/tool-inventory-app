const baseUrl = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || 'http://127.0.0.1:3000';

async function check(path, expectedStatus = 200) {
  const response = await fetch(`${baseUrl}${path}`);
  if (response.status !== expectedStatus) {
    const body = await response.text().catch(() => '');
    throw new Error(`${path} returned HTTP ${response.status}. ${body.slice(0, 200)}`);
  }
  return response;
}

await check('/');

const health = await fetch(`${baseUrl}/api/health`);
if (![200, 503].includes(health.status)) {
  throw new Error(`/api/health returned HTTP ${health.status}`);
}

const text = await health.text();
console.log(`App reachable: ${baseUrl}`);
console.log(`/api/health HTTP ${health.status}`);
console.log(text.slice(0, 300));
