// Minimal Ollama client. Talks to /api/chat with native tool calling.
// Docs: https://github.com/ollama/ollama/blob/main/docs/api.md

export class OllamaClient {
  constructor({ host = "http://localhost:11434", model, contextLength = 32768, temperature = 0.2 } = {}) {
    if (!model) throw new Error("OllamaClient: model is required");
    this.host = host.replace(/\/$/, "");
    this.model = model;
    this.contextLength = contextLength;
    this.temperature = temperature;
  }

  async chat({ messages, tools, signal }) {
    const body = {
      model: this.model,
      messages,
      stream: false,
      options: {
        num_ctx: this.contextLength,
        temperature: this.temperature,
      },
    };
    if (tools && tools.length) body.tools = tools;

    const res = await fetch(`${this.host}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Ollama ${res.status}: ${text || res.statusText}`);
    }
    const data = await res.json();
    return data;
  }

  async listModels() {
    const res = await fetch(`${this.host}/api/tags`);
    if (!res.ok) throw new Error(`Ollama ${res.status}`);
    const data = await res.json();
    return (data.models || []).map((m) => m.name);
  }

  async ping() {
    try {
      const res = await fetch(`${this.host}/api/tags`, { method: "GET" });
      return res.ok;
    } catch {
      return false;
    }
  }
}

// Build a tool spec list from our internal tool registry.
export function toolsToOllama(toolDefs) {
  return toolDefs.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}
