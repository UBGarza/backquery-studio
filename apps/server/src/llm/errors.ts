/** A problem talking to the language model. Its message is safe to show the user: it never contains the API key. */
export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmError";
  }
}
