import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";
import { DynamoDBClient, TransactWriteItemsCommand, UpdateItemCommand } from "@aws-sdk/client-dynamodb";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { verificationMessage } from "./message.mjs";

const db = new DynamoDBClient({ maxAttempts: 2 });
const ses = new SESv2Client({ maxAttempts: 1 });
const table = process.env.OTP_TABLE;
const origins = (process.env.OTP_ALLOWED_ORIGINS || "").split(",").filter(Boolean);
const digest = value => createHash("sha256").update(value).digest("hex");
const key = id => ({ id: { S: id } });
const number = value => ({ N: String(value) });
const lifetime = 300;
const cooldown = 60;
const emailPattern = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

// The random session key stays with the browser. Neither it nor the code is stored in DynamoDB.
const answer = (session, email, code) => createHmac("sha256", session)
  .update(email + "\0" + code).digest("hex");

function response(statusCode, payload) {
  return { statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(payload) };
}

function quota(id, now, period, limit) {
  const bucket = Math.floor(now / period);
  return { Update: {
    TableName: table,
    Key: key(id + ":" + bucket),
    UpdateExpression: "SET expiresAt = :end ADD deliveries :one",
    ConditionExpression: "attribute_not_exists(deliveries) OR deliveries < :limit",
    ExpressionAttributeValues: {
      ":end": number((bucket + 1) * period), ":one": number(1), ":limit": number(limit)
    }
  }};
}

async function start(email, language, ip, now) {
  const session = randomBytes(32).toString("hex");
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const expiresAt = now + lifetime;
  // A resend replaces the only active challenge. Reserve both quotas before sending.
  try {
    await db.send(new TransactWriteItemsCommand({ TransactItems: [
      { Put: {
        TableName: table,
        Item: {
          ...key("code:" + digest(email)),
          sessionHash: { S: digest(session) },
          answerHash: { S: answer(session, email, code) },
          attemptsLeft: number(5), nextSend: number(now + cooldown), expiresAt: number(expiresAt)
        },
        ConditionExpression: "attribute_not_exists(nextSend) OR nextSend <= :now",
        ExpressionAttributeValues: { ":now": number(now) }
      }},
      quota("email:" + digest(email), now, 86400, 5),
      quota("ip:" + digest(ip), now, 3600, 30)
    ] }));
  } catch (error) {
    if (error.name === "TransactionCanceledException" &&
        error.CancellationReasons?.some(reason => reason.Code === "ConditionalCheckFailed")) {
      return response(429, { error: error.CancellationReasons[0].Code === "ConditionalCheckFailed" ? "cooldown" : "limit" });
    }
    throw error;
  }
  const message = verificationMessage(process.env.SES_FROM_EMAIL, email, code, language);
  await ses.send(new SendEmailCommand(message));
  return response(200, { session, expiresAt: expiresAt * 1000, resendAfter: cooldown });
}

async function verify(email, session, code, now) {
  const active = "sessionHash = :session AND expiresAt > :now AND attemptsLeft > :zero";
  const params = {
    TableName: table,
    Key: key("code:" + digest(email)),
    ExpressionAttributeValues: {
      ":session": { S: digest(session) }, ":answer": { S: answer(session, email, code) },
      ":now": number(now), ":zero": number(0)
    }
  };
  try {
    // Only one concurrent submission can consume the challenge. Keep the resend cooldown.
    await db.send(new UpdateItemCommand({
      ...params, ConditionExpression: active + " AND answerHash = :answer",
      UpdateExpression: "REMOVE sessionHash, answerHash"
    }));
    return response(200, { verified: true });
  } catch (error) {
    if (error.name !== "ConditionalCheckFailedException") throw error;
  }
  try {
    const result = await db.send(new UpdateItemCommand({
      ...params, ConditionExpression: active + " AND answerHash <> :answer",
      UpdateExpression: "SET attemptsLeft = attemptsLeft - :one",
      ExpressionAttributeValues: { ...params.ExpressionAttributeValues, ":one": number(1) },
      ReturnValues: "UPDATED_NEW"
    }));
    if (Number(result.Attributes.attemptsLeft.N) > 0) return response(422, { error: "incorrect" });
  } catch (error) {
    if (error.name !== "ConditionalCheckFailedException") throw error;
  }
  return response(410, { error: "expired" });
}

export async function handler(event) {
  const http = event.requestContext?.http;
  if (!origins.includes(event.headers?.origin)) return response(403, { error: "origin" });
  if (http?.method !== "POST" || !["/start", "/verify"].includes(http.path)) return response(404, { error: "route" });
  let input;
  try { input = JSON.parse(event.body); }
  catch { return response(400, { error: "request" }); }
  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  if (email.length > 120 || !emailPattern.test(email)) return response(400, { error: "email" });

  const now = Math.floor(Date.now() / 1000);
  try {
    if (http.path === "/start") {
      const language = ["ms", "ta"].includes(input.language) ? input.language : "en";
      return await start(email, language, http.sourceIp, now);
    }
    if (typeof input.session !== "string" || !/^[a-f0-9]{64}$/.test(input.session) ||
        typeof input.code !== "string" || !/^[0-9]{6}$/.test(input.code)) {
      return response(400, { error: "code" });
    }
    return await verify(email, input.session, input.code, now);
  } catch (error) {
    // Never log the event, submitted code, email, or provider response.
    console.error("Email verification failed", error.name);
    return response(502, { error: "unavailable" });
  }
}
