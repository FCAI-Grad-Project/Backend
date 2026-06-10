import type {
  ChatCompletionCreateParamsStreaming,
  ChatCompletionChunk,
} from "openai/resources/chat/completions";
import type { Stream } from "openai/streaming";

export interface ILLMClient {
  chat: {
    completions: {
      create(
        params: ChatCompletionCreateParamsStreaming,
      ): Promise<Stream<ChatCompletionChunk>>;
    };
  };
}
