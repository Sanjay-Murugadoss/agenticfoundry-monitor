// Option B: Explicit token summary Code node for n8n workflows
const items = $input.all();
return items.map((item) => ({
  json: {
    ...item.json,
    tokens: {
      prompt: Number(item.json?.usage?.prompt_tokens || 0),
      completion: Number(item.json?.usage?.completion_tokens || 0),
      total: Number(item.json?.usage?.total_tokens || 0),
    },
  },
}));
