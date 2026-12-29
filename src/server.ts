import "dotenv/config";
import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import { PrismaClient, Plan } from "@prisma/client";
import argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

const db=new PrismaClient(), app=Fastify({logger:true,bodyLimit:10*1024*1024,trustProxy:true});
const limits:Record<Plan,number>={FREE:100,PREMIUM:5000,ENTERPRISE:50000,OWNER:Number.MAX_SAFE_INTEGER};
const rank:Record<Plan,number>={FREE:0,PREMIUM:1,ENTERPRISE:2,OWNER:3};
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const newKey=()=>"kyamz_"+randomBytes(30).toString("base64url");
type Claims={id:string;email:string;plan:Plan;name:string};
declare module "@fastify/jwt"{interface FastifyJWT{user:Claims}}
const fail=(statusCode:number,message:string)=>Object.assign(new Error(message),{statusCode});
const auth=async(req:any)=>{try{await req.jwtVerify()}catch{throw fail(401,"Authentication required")}};
const owner=async(req:any)=>{await auth(req);const current=await db.user.findUnique({where:{id:req.user.id},select:{plan:true,active:true}});if(!current||!current.active)throw fail(403,"Account inactive");if(current.plan!=="OWNER")throw fail(403,"Owner access required");req.user.plan=current.plan};
const out=(success:boolean,message:string,result:unknown=null,extra:Record<string,unknown>={})=>({api:"Kyamz-Api",success,message,result,...extra});
await app.register(cors,{origin:process.env.APP_ORIGIN||true});
await app.register(helmet,{contentSecurityPolicy:false});
await app.register(jwt,{secret:process.env.JWT_SECRET||"unsafe-development-secret-change-me"});
await app.register(rateLimit,{max:120,timeWindow:"1 minute"});
app.setErrorHandler((error: unknown,req,reply)=>{req.log.error(error);const err=error as {statusCode?:number;name?:string;message?:string};const isValidation=err?.name==="ZodError";const status=err?.statusCode??(isValidation?400:500);const message=status>=500?"Internal server error":String(err?.message??"Request error");reply.code(status).send(out(false,message,null,{code:status===401?"UNAUTHORIZED":status===403?"FORBIDDEN":isValidation?"VALIDATION_ERROR":"REQUEST_ERROR"}))});

async function bootstrapOwner(){
 const email=process.env.OWNER_EMAIL?.trim().toLowerCase(),password=process.env.OWNER_PASSWORD;
 if(!email||!password)return;
 const existing=await db.user.findFirst({where:{plan:"OWNER"}});
 if(existing){if(existing.email!==email)app.log.warn("Owner already exists; second owner bootstrap blocked.");return}
 const user=await db.user.upsert({where:{email},update:{},create:{email,name:process.env.OWNER_NAME||"Owner",passwordHash:await argon2.hash(password),plan:"OWNER"}});
 const key=newKey();await db.apiKey.create({data:{userId:user.id,label:"Owner key",prefix:key.slice(0,13),keyHash:hash(key)}});
 app.log.info("Initial owner account provisioned.");
}
await bootstrapOwner();

app.get("/health",async()=>out(true,"KYAMZ API online",{status:"ok",timestamp:new Date().toISOString()}));
app.post("/auth/register",async(req,reply)=>{
 const b=z.object({name:z.string().min(2).max(60),email:z.string().email().max(180),password:z.string().min(10).max(128)}).parse(req.body);
 const email=b.email.toLowerCase();if(await db.user.findUnique({where:{email}}))return reply.code(409).send(out(false,"Email already registered",null,{code:"EMAIL_EXISTS"}));
 const user=await db.user.create({data:{name:b.name,email,passwordHash:await argon2.hash(b.password)}});
 const raw=newKey();await db.apiKey.create({data:{userId:user.id,label:"Default",prefix:raw.slice(0,13),keyHash:hash(raw)}});
 const token=app.jwt.sign({id:user.id,email,plan:user.plan,name:user.name},{expiresIn:"7d"});
 return reply.code(201).send(out(true,"Account created",{token,user:{id:user.id,name:user.name,email,plan:user.plan},apiKey:raw}));
});
app.post("/auth/login",async(req,reply)=>{
 const b=z.object({email:z.string().email(),password:z.string().min(1)}).parse(req.body);
 const u=await db.user.findUnique({where:{email:b.email.toLowerCase()}});
 if(!u||!await argon2.verify(u.passwordHash,b.password))return reply.code(401).send(out(false,"Invalid email or password"));
 if(!u.active)return reply.code(403).send(out(false,"Account suspended"));
 const token=app.jwt.sign({id:u.id,email:u.email,plan:u.plan,name:u.name},{expiresIn:"7d"});
 return out(true,"Login successful",{token,user:{id:u.id,name:u.name,email:u.email,plan:u.plan}});
});
app.get("/auth/me",{preHandler:auth},async req=>{
 const u=await db.user.findUniqueOrThrow({where:{id:req.user.id},select:{id:true,name:true,email:true,plan:true,planExpiresAt:true,active:true,createdAt:true}});
 const start=new Date();start.setHours(0,0,0,0);
 const [keys,used]=await Promise.all([db.apiKey.findMany({where:{userId:u.id,active:true},select:{id:true,label:true,prefix:true,lastUsedAt:true,createdAt:true}}),db.apiLog.count({where:{userId:u.id,createdAt:{gte:start}}})]);
 return out(true,"Account loaded",{user:u,keys,usage:{used,limit:limits[u.plan],remaining:u.plan==="OWNER"?null:Math.max(0,limits[u.plan]-used)}});
});
app.post("/keys/rotate",{preHandler:auth},async req=>{
 await db.apiKey.updateMany({where:{userId:req.user.id,active:true},data:{active:false}});
 const raw=newKey();await db.apiKey.create({data:{userId:req.user.id,label:"Rotated key",prefix:raw.slice(0,13),keyHash:hash(raw)}});
 return out(true,"API key rotated",{apiKey:raw});
});
app.get("/dashboard/summary",{preHandler:auth},async req=>{
 const since=new Date();since.setHours(0,0,0,0);
 const [total,today,logs,endpoints]=await Promise.all([db.apiLog.count({where:{userId:req.user.id}}),db.apiLog.count({where:{userId:req.user.id,createdAt:{gte:since}}}),db.apiLog.findMany({where:{userId:req.user.id},orderBy:{createdAt:"desc"},take:20}),db.apiEndpoint.count({where:{active:true,public:true}})]);
 return out(true,"Dashboard summary",{totalRequests:total,requestsToday:today,recentLogs:logs,availableEndpoints:endpoints});
});
app.get("/docs/endpoints",async()=>out(true,"Public endpoints",await db.apiEndpoint.findMany({where:{public:true,active:true},select:{name:true,description:true,path:true,method:true,category:true,minPlan:true,responseType:true}})));
app.get("/owner/overview",{preHandler:owner},async()=>{
 const [users,premium,enterprise,requests,today,endpoints,logs]=await Promise.all([db.user.count(),db.user.count({where:{plan:"PREMIUM"}}),db.user.count({where:{plan:"ENTERPRISE"}}),db.apiLog.count(),db.apiLog.count({where:{createdAt:{gte:new Date(new Date().setHours(0,0,0,0))}}}),db.apiEndpoint.count(),db.apiLog.findMany({orderBy:{createdAt:"desc"},take:20,include:{user:{select:{email:true}}}})]);
 return out(true,"Owner overview",{users,premium,enterprise,requests,requestsToday:today,endpoints,logs});
});
app.get("/owner/users",{preHandler:owner},async()=>out(true,"Users",await db.user.findMany({orderBy:{createdAt:"desc"},take:300,select:{id:true,name:true,email:true,plan:true,active:true,planExpiresAt:true,createdAt:true}})));
app.post("/owner/users",{preHandler:owner},async(req,reply)=>{
 const b=z.object({name:z.string().min(2).max(60),email:z.string().email().max(180),password:z.string().min(10).max(128)}).parse(req.body);
 const email=b.email.trim().toLowerCase();
 if(await db.user.findUnique({where:{email}}))return reply.code(409).send(out(false,"Email already registered",null,{code:"EMAIL_EXISTS"}));
 const user=await db.user.create({data:{name:b.name.trim(),email,passwordHash:await argon2.hash(b.password),plan:"OWNER"}});
 const raw=newKey();
 await db.apiKey.create({data:{userId:user.id,label:"Owner key",prefix:raw.slice(0,13),keyHash:hash(raw)}});
 return reply.code(201).send(out(true,"Owner account created",{user:{id:user.id,name:user.name,email:user.email,plan:user.plan,active:user.active},apiKey:raw}));
});

app.patch("/owner/users/:id",{preHandler:owner},async req=>{
 const {id}=z.object({id:z.string()}).parse(req.params);
 const b=z.object({plan:z.enum(["FREE","PREMIUM","ENTERPRISE"]),active:z.boolean().optional(),days:z.number().int().positive().max(3650).optional()}).parse(req.body);
 const target=await db.user.findUnique({where:{id}});if(!target)throw fail(404,"User not found");
 const expires=b.days?new Date(Date.now()+b.days*86400000):b.plan==="FREE"?null:undefined;
 const user=await db.user.update({where:{id},data:{plan:b.plan,active:b.active,planExpiresAt:expires}});
 return out(true,"User updated",{id:user.id,plan:user.plan,active:user.active,planExpiresAt:user.planExpiresAt});
});
const endpointSchema=z.object({name:z.string().min(2).max(80),description:z.string().max(500).default(""),path:z.string().regex(/^\/api\/v1\/[a-z0-9\/_-]+$/).max(160),method:z.enum(["GET","POST","PUT","PATCH","DELETE"]),category:z.string().max(50).default("General"),minPlan:z.enum(["FREE","PREMIUM","ENTERPRISE","OWNER"]).default("FREE"),responseType:z.enum(["json","text","link","image"]).default("json"),responseBody:z.unknown(),public:z.boolean().default(true),active:z.boolean().default(true)});
app.get("/owner/endpoints",{preHandler:owner},async()=>out(true,"Endpoints",await db.apiEndpoint.findMany({orderBy:{createdAt:"desc"}})));
app.post("/owner/endpoints",{preHandler:owner},async(req,reply)=>{
 const b=endpointSchema.parse(req.body);if(await db.apiEndpoint.findUnique({where:{path:b.path}}))return reply.code(409).send(out(false,"Endpoint path already exists"));
 const ep=await db.apiEndpoint.create({data:{...b,responseBody:b.responseBody as any}});return reply.code(201).send(out(true,"Endpoint created",ep));
});
app.patch("/owner/endpoints/:id",{preHandler:owner},async req=>{
 const {id}=z.object({id:z.string()}).parse(req.params),b=endpointSchema.partial().parse(req.body);
 return out(true,"Endpoint updated",await db.apiEndpoint.update({where:{id},data:{...b,responseBody:b.responseBody as any}}));
});
app.delete("/owner/endpoints/:id",{preHandler:owner},async req=>{
 const {id}=z.object({id:z.string()}).parse(req.params);await db.apiEndpoint.delete({where:{id}});return out(true,"Endpoint deleted");
});

// Configuration-based endpoint responses only. Uploaded code is never eval'ed in this process.
app.all("/api/v1/*",async(req,reply)=>{
 const started=Date.now(),p=req.url.split("?")[0],ep=await db.apiEndpoint.findUnique({where:{path:p}});
 if(!ep||!ep.active||!ep.public)return reply.code(404).send(out(false,"Endpoint not found",null,{code:"ENDPOINT_NOT_FOUND"}));
 if(req.method!==ep.method)return reply.code(405).send(out(false,"Method not allowed",null,{code:"METHOD_NOT_ALLOWED"}));
 const raw=String(req.headers["x-api-key"]||"");if(!raw.startsWith("kyamz_"))return reply.code(401).send(out(false,"API Key required",null,{code:"API_KEY_REQUIRED"}));
 const key=await db.apiKey.findUnique({where:{keyHash:hash(raw)},include:{user:true}});
 if(!key||!key.active||!key.user.active)return reply.code(401).send(out(false,"Invalid API Key",null,{code:"INVALID_API_KEY"}));
 const u=key.user;if(u.planExpiresAt&&u.planExpiresAt<new Date()&&u.plan!=="OWNER")return reply.code(403).send(out(false,"Subscription expired",null,{code:"PLAN_EXPIRED"}));
 if(rank[u.plan]<rank[ep.minPlan])return reply.code(403).send(out(false,"Plan cannot access endpoint",null,{code:"PLAN_REQUIRED"}));
 const day=new Date(); day.setHours(0,0,0,0);
 const used=u.plan==="OWNER"?0:await db.apiLog.count({where:{userId:u.id,createdAt:{gte:day}}});
 if(used>=limits[u.plan])return reply.code(429).send(out(false,"Daily request limit exceeded",null,{code:"DAILY_LIMIT_EXCEEDED",limit:limits[u.plan],used,remaining:0,reset:new Date(day.getTime()+86400000).toISOString()}));
 await db.apiKey.update({where:{id:key.id},data:{lastUsedAt:new Date()}});
 const body=ep.responseBody as any;let result:unknown=body;
 if(ep.responseType==="text")result=String(body?.text??body??"");
 if(ep.responseType==="link"||ep.responseType==="image")result={url:String(body?.url??"")};
 const durationMs=Date.now()-started;
 await db.apiLog.create({data:{userId:u.id,endpointId:ep.id,method:req.method,path:p,statusCode:200,durationMs,ipAddress:req.ip}});
 return reply.send(out(true,"Request successful",result,{usage:{used:used+1,limit:limits[u.plan],remaining:u.plan==="OWNER"?null:Math.max(0,limits[u.plan]-used-1)}}));
});
app.get("/",async()=>out(true,"Kyamz API backend",{status:"online",docs:"/docs/endpoints"}));
app.setNotFoundHandler((_req,reply)=>reply.code(404).send(out(false,"Route not found",null,{code:"NOT_FOUND"})));
try{await app.listen({port:Number(process.env.PORT||3000),host:process.env.HOST||"0.0.0.0"})}catch(e){app.log.error(e);process.exit(1)}
