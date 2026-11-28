import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root=path.dirname(fileURLToPath(import.meta.url));
const dist=path.join(root,"dist");
const upstream=new URL(process.env.VELTRIX_API_ORIGIN||"https://veltrix-jrrg.onrender.com");
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".ico":"image/x-icon",".woff2":"font/woff2"};
const server=http.createServer((req,res)=>{
  if(req.url==="/healthz"){res.writeHead(200,{"content-type":"application/json"});res.end(JSON.stringify({status:"ok",service:"veltrix-admin"}));return;}
  if(req.url?.startsWith("/api/")){
    const proxy=http.request({protocol:upstream.protocol,hostname:upstream.hostname,port:upstream.port||undefined,path:req.url,method:req.method,headers:{...req.headers,host:upstream.host,origin:undefined,referer:undefined}},remote=>{
      res.writeHead(remote.statusCode||502,remote.headers);remote.pipe(res);
    });
    proxy.on("error",()=>{if(!res.headersSent){res.writeHead(502,{"content-type":"application/json"});res.end(JSON.stringify({error:"Marketplace API is temporarily unavailable."}));}});
    req.pipe(proxy);return;
  }
  const pathname=decodeURIComponent(new URL(req.url||"/","http://localhost").pathname);
  const candidate=path.resolve(dist,"."+pathname);
  const safe=candidate.startsWith(dist+path.sep)||candidate===path.join(dist,"index.html");
  const target=safe&&fs.existsSync(candidate)&&fs.statSync(candidate).isFile()?candidate:path.join(dist,"index.html");
  fs.readFile(target,(err,data)=>{if(err){res.writeHead(503,{"content-type":"text/plain"});res.end("VELTRIX Control is building. Please try again shortly.");return;}res.writeHead(200,{"content-type":mime[path.extname(target)]||"application/octet-stream","cache-control":target.endsWith("index.html")?"no-cache":"public, max-age=31536000, immutable"});res.end(data);});
});
const port=Number(process.env.PORT||10000);server.listen(port,"0.0.0.0",()=>console.log("VELTRIX Control listening on "+port));