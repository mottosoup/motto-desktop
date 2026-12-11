const DEMO_MANIFEST_ID = "quileYudf7VNQkGIFhOOthwcM5hzNZjVABBSNJ2dRbQ";
const DEMO_CONTENT_ID = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC";
const DEMO_MANIFEST = {"version":1,"type":"motto.chapter.free","publisher":"0x28972972eA7c8d436F2B522CE50819Cd523958Dc","chapterId":"0xb85a929d4b3a7508e4de96492b97e7bfbf15cfededc90dc0f263e48f90b17b83","chapterIndex":1,"title":"Motto demo chapter","price":"0","content":"ar://CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC","contentHash":"0x1806ff5173e6586429924b6df729f6563a594598f022f06ca3b8c4352fda80c1","signature":"0x5ac644d0f5bc3126e5bb0fc4d5d58fad2d5dfdb11aec87f17be737cce2be3f605a970913836bdebcef01432ad371bca8fef12bcc4859ed791a027d2a397b53001c"};
const DEMO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675"><rect width="1200" height="675" fill="#17151c"/><text x="90" y="300" fill="#f7f4ee" font-size="74" font-family="Georgia">Motto demo chapter</text><text x="92" y="390" fill="#b9b0c2" font-size="30" font-family="Georgia">Hosted on Sei testnet · free preview</text></svg>`;

function headers(contentType: string) {
  return {
    "access-control-allow-origin": "*",
    "content-type": contentType,
    "cache-control": "public, max-age=300",
  };
}

export async function onRequest(context: any) {
  const url = new URL(context.request.url);
  const id = url.pathname.replace(/^\/arweave\//, "");
  if (id === DEMO_MANIFEST_ID) {
    return new Response(JSON.stringify(DEMO_MANIFEST), { headers: headers("application/json") });
  }
  if (id === DEMO_CONTENT_ID) {
    return new Response(DEMO_SVG, { headers: headers("image/svg+xml") });
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(id)) {
    return new Response("not found", { status: 404, headers: { "access-control-allow-origin": "*" } });
  }
  const upstream = await fetch(`https://arweave.net/${id}`);
  const output = new Headers(upstream.headers);
  output.set("access-control-allow-origin", "*");
  output.delete("content-security-policy");
  return new Response(upstream.body, { status: upstream.status, headers: output });
}
