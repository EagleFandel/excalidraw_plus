import { Injectable } from "@nestjs/common";

import {
  AiDisabledError,
  InvalidInputError,
} from "../common/exceptions/domain-errors";

import type { ConfigService } from "@nestjs/config";

import type { AuditService } from "../audit/audit.service";

import type { OpenAiCompatibleProvider } from "./providers/openai-compatible.provider";

type AiMessage = {
  role: "user" | "assistant";
  content: string;
};

@Injectable()
export class AiService {
  constructor(
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
    private readonly openAiProvider: OpenAiCompatibleProvider,
  ) {}

  async generateDiagramToCode(input: {
    userId: string;
    texts: string[];
    image: string;
    theme?: string;
  }) {
    this.assertEnabled();

    const model =
      this.configService.get<string>("AI_DIAGRAM_TO_CODE_MODEL") ||
      "gpt-4.1-mini";
    const prompt = [
      "Generate an HTML document based on the provided diagram context.",
      "Return only HTML markup, no markdown fences.",
      `Theme hint: ${input.theme || "light"}`,
      `Extracted texts: ${input.texts.join(" | ") || "(none)"}`,
      `Image data URL: ${input.image}`,
    ].join("\n");

    const html = await this.openAiProvider.completeText({
      model,
      messages: [
        {
          role: "system",
          content:
            "You are a deterministic diagram-to-code assistant. Produce valid HTML output only.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
    });

    await this.auditService.log({
      action: "AI_DIAGRAM_TO_CODE",
      actorUserId: input.userId,
      metadata: {
        model,
      },
    });

    return { html };
  }

  async generateTextToDiagram(input: {
    userId: string;
    messages: AiMessage[];
  }) {
    this.assertEnabled();

    if (!input.messages.length) {
      throw new InvalidInputError("messages is required");
    }

    const model =
      this.configService.get<string>("AI_TEXT_TO_DIAGRAM_MODEL") ||
      "gpt-4.1-mini";

    const generatedResponse = await this.openAiProvider.completeText({
      model,
      messages: [
        {
          role: "system",
          content:
            "You help users draft concise diagram descriptions and structure suggestions.",
        },
        ...input.messages,
      ],
    });

    await this.auditService.log({
      action: "AI_TEXT_TO_DIAGRAM",
      actorUserId: input.userId,
      metadata: {
        model,
        messages: input.messages.length,
      },
    });

    return generatedResponse;
  }

  async generateTextToDiagramScene(input: { userId: string; prompt: string }) {
    this.assertEnabled();

    const model =
      this.configService.get<string>("AI_TEXT_TO_DIAGRAM_MODEL") ||
      "gpt-4.1-mini";

    const systemPrompt = [
      "You are an expert diagram assistant that converts text descriptions into Excalidraw diagrams.",
      "Return ONLY a valid JSON object with NO markdown code fences, NO explanation, and NO extra text.",
      "The JSON must conform to the Excalidraw scene format with the following structure:",
      '{ "type": "excalidraw", "version": 2, "source": "https://excalidraw.com", "elements": [...], "appState": { ... } }',
      "",
      "Requirements for elements:",
      "- Use rectangle, ellipse, diamond, arrow, text, and line types.",
      "- Assign unique ids (any string) and version numbers (start at 1).",
      "- Set x, y, width, height for shapes.",
      "- Use strokeColor, backgroundColor with valid hex codes.",
      "- Connect related shapes with arrow elements (set startBinding/endBinding to element ids).",
      "- Add text labels inside or near shapes.",
      "- Keep the diagram clean, well-spaced, and logically organized.",
      "",
      "Requirements for appState:",
      "- Include viewBackgroundColor (e.g., '#ffffff').",
      "- Set zoom value to { value: 1 as a number }.",
      "- Include minimal other fields to make it a valid scene.",
      "",
      "Important: the output must be parseable by JSON.parse() directly.",
    ].join("\n");

    const raw = await this.openAiProvider.completeText({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: input.prompt },
      ],
    });

    let scene: Record<string, unknown>;
    try {
      scene = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      throw new InvalidInputError("AI response was not valid JSON");
    }

    await this.auditService.log({
      action: "AI_TEXT_TO_DIAGRAM_SCENE",
      actorUserId: input.userId,
      metadata: { model, promptLength: input.prompt.length },
    });

    return scene;
  }

  private assertEnabled() {
    const enabled = Boolean(this.configService.get<boolean>("AI_ENABLED"));
    if (!enabled) {
      throw new AiDisabledError();
    }
  }
}
