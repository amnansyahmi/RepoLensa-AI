import { describe, expect, it, vi } from "vitest";
import { downloadGraph, toMermaid, toSvg } from "./export";
import { analyze, type Analysis } from "./analyzer";
const graph: Analysis = {
  nodes: [
    {id:"a.ts",label:'<img onerror="x">',directory:"src",extension:"ts",lines:2,external:false},
    {id:"b.ts",label:"b.ts",directory:"src",extension:"ts",lines:3,external:false}
  ],
  edges:[{source:"a.ts",target:"b.ts",kind:"import"}], unresolved:0
};
describe("architecture exports",()=>{
  it("outputs well-formed Mermaid node identifiers",()=>{
    const text=toMermaid(graph);
    expect(text).toContain("flowchart LR");
    expect(text).toContain("n0 --> n1");
    expect(text).toContain('n0["<img onerror=\\"x\\">"]');
  });
  it("escapes user-controlled labels in SVG",()=>{
    const svg=toSvg(graph);
    expect(svg).toContain("&lt;img onerror=&quot;x&quot;&gt;");
    expect(svg).not.toContain('<img onerror="x">');
    expect(svg).toContain("<svg ");
  });
});


it("downloads stable graph metadata without exporting the source files", async () => {
  const files = [
    { path: "src/main file.ts", content: "import './lib [v2]';" },
    { path: "src/lib [v2].ts", content: "export const value = 'source-only marker';" },
    { path: 'src/say "hi" & café.ts', content: "// private comment" }
  ];
  const blobs: Blob[] = [];
  vi.stubGlobal("URL", {
    createObjectURL(blob: Blob) { blobs.push(blob); return "blob:local"; },
    revokeObjectURL: vi.fn()
  });
  vi.stubGlobal("document", {
    createElement: () => ({ click: vi.fn(), remove: vi.fn() }),
    body: { appendChild: vi.fn() }
  });
  vi.stubGlobal("window", { setTimeout: (fn: () => void) => fn() });
  try {
    for (const format of ["json", "mermaid"] as const) {
      await downloadGraph(analyze(files), format, "LR");
      await downloadGraph(analyze(files), format, "LR");
    }
    const [json, jsonAgain, mermaid, mermaidAgain] = await Promise.all(blobs.map(blob => blob.text()));
    expect(json).toBe(jsonAgain);
    expect(mermaid).toBe(mermaidAgain);
    const { schemaVersion, analysis } = JSON.parse(json);
    expect(schemaVersion).toBe(1);
    expect(analysis.nodes.map((node: { id: string }) => node.id)).toEqual(files.map(file => file.path));
    expect(analysis.edges).toEqual([{ source: files[0].path, target: files[1].path, kind: "import" }]);
    expect(mermaid).toContain('n0["main file.ts"]');
    expect(mermaid).toContain('n1["lib [v2].ts"]');
    expect(mermaid).toContain('n2["say \\"hi\\" & café.ts"]');
    expect(mermaid).toContain("n0 --> n1");
    for (const text of [json, mermaid]) {
      expect(text).not.toContain("source-only marker");
      expect(text).not.toContain("private comment");
      expect(text).not.toContain("import './lib");
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
