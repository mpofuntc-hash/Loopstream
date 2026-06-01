const fs = require("node:fs");
const path = require("node:path");
require("dotenv").config({ path: ".env.local" });
require("dotenv").config();
const axios = require("axios");
const FormData = require("form-data");

async function uploadToMixDrop(filePath) {
  const apiKey = requiredEnv("MIXDROP_API_KEY");
  const uploadUrl = process.env.MIXDROP_UPLOAD_URL || "https://api.mixdrop.ag/file/upload";

  const form = new FormData();
  form.append("file", fs.createReadStream(filePath), path.basename(filePath));

  const params = { key: apiKey };
  if (process.env.MIXDROP_EMAIL) params.email = process.env.MIXDROP_EMAIL;

  const response = await axios.post(uploadUrl, form, {
    params,
    headers: form.getHeaders(),
    maxBodyLength: Infinity,
    maxContentLength: Infinity
  });

  const embedUrl = extractMixDropEmbed(response.data);
  if (!embedUrl) throw new Error(`MixDrop upload succeeded but no embed link was returned: ${JSON.stringify(response.data)}`);
  return embedUrl;
}

async function uploadToDoodStream(filePath) {
  const apiKey = requiredEnv("DOODSTREAM_API_KEY");
  const serverEndpoint = process.env.DOODSTREAM_UPLOAD_SERVER_URL || "https://doodapi.co/api/upload/server";

  const serverResponse = await axios.get(serverEndpoint, {
    params: { key: apiKey }
  });
  const uploadUrl = serverResponse.data?.result;
  if (!uploadUrl) throw new Error(`DoodStream did not return an upload server: ${JSON.stringify(serverResponse.data)}`);

  const form = new FormData();
  form.append("api_key", apiKey);
  form.append("file", fs.createReadStream(filePath), path.basename(filePath));

  const uploadResponse = await axios.post(uploadUrl, form, {
    headers: form.getHeaders(),
    maxBodyLength: Infinity,
    maxContentLength: Infinity
  });

  const embedUrl = extractDoodStreamEmbed(uploadResponse.data);
  if (!embedUrl) throw new Error(`DoodStream upload succeeded but no embed link was returned: ${JSON.stringify(uploadResponse.data)}`);
  return embedUrl;
}

function extractMixDropEmbed(payload) {
  const result = payload?.result || payload;
  const direct =
    result?.embedurl ||
    result?.embed_url ||
    result?.embed ||
    result?.url ||
    payload?.embedurl ||
    payload?.embed_url;

  if (direct) return direct;

  const fileRef = result?.fileref || result?.file_ref || result?.filecode || result?.file_code;
  return fileRef ? `https://mixdrop.ag/e/${fileRef}` : "";
}

function extractDoodStreamEmbed(payload) {
  const first = Array.isArray(payload?.result) ? payload.result[0] : payload?.result || payload;
  const direct =
    first?.embed_url ||
    first?.embedUrl ||
    first?.embed ||
    first?.protected_embed ||
    payload?.embed_url;

  if (direct) return direct;

  const fileCode = first?.filecode || first?.file_code || first?.code;
  return fileCode ? `https://doodstream.com/e/${fileCode}` : "";
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}.`);
  return value;
}

module.exports = {
  uploadToMixDrop,
  uploadToDoodStream
};
