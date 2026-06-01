require("dotenv").config({ path: ".env.local" });
require("dotenv").config();
const { MongoClient } = require("mongodb");

let cachedClient;
let cachedDb;

async function getDb() {
  if (!process.env.MONGODB_URI) throw new Error("Missing MONGODB_URI.");

  if (cachedDb) return cachedDb;

  cachedClient = cachedClient || new MongoClient(process.env.MONGODB_URI);
  await cachedClient.connect();
  cachedDb = cachedClient.db("loopstream");
  return cachedDb;
}

async function insertVideo(document) {
  const db = await getDb();
  const result = await db.collection("videos").insertOne(document);
  return result.insertedId;
}

module.exports = {
  getDb,
  insertVideo
};
