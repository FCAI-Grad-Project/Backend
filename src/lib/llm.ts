import OpenAI from "openai";
import { env } from "../config/env";

export const llm = new OpenAI({
  baseURL: env.llm.base_url,
  apiKey: env.llm.api_key,
});
