// The users collection's indexes for accounts without an email (2026-12-09, lib/accounts.ts). Once, on the server,
// in the web container (it has the driver and MONGODB_URI):
//
//   docker exec -i infra-web-1 node --input-type=module - < scripts/accounts-indexes.mjs
//
// The unique email index becomes partial (only documents that have an email), so several name-only accounts can
// exist; a case-insensitive name index serves the sign-in by name. Run twice, it changes nothing the second time.
import { MongoClient } from "mongodb";

const cl = await new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 }).connect();
try {
  const users = cl.db().collection("users");
  const have = await users.indexes();
  const name = (n) => have.some((i) => i.name === n);
  if (!name("email_unique_when_set")) {
    await users.createIndex({ email: 1 }, { name: "email_unique_when_set", unique: true, partialFilterExpression: { email: { $type: "string" } } });
    console.log("made email_unique_when_set");
  }
  if (name("email_1")) {
    await users.dropIndex("email_1");
    console.log("dropped email_1 (unique for every document, an account without an email counted as null)");
  }
  if (!name("name_ci")) {
    await users.createIndex({ name: 1 }, { name: "name_ci", collation: { locale: "en", strength: 2 } });
    console.log("made name_ci");
  }
  console.log("indexes:", (await users.indexes()).map((i) => i.name).join(", "));
} finally {
  await cl.close();
}
