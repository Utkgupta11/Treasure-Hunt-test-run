export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 res.setHeader("Content-Type","application/json; charset=utf-8");
 res.setHeader("X-Content-Type-Options","nosniff");
 if(req.method!=="POST"){res.setHeader("Allow","POST");return res.status(405).json({ok:false});}
 res.setHeader("Set-Cookie","foyay_organiser_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
 return res.status(200).json({ok:true});
}
