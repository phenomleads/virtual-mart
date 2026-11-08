// The model decides what the shopper's answer means (D49); code applies it (conversation.ts).
// One small schema per question type, with no nullable fields: with nullable fields gemma padded its JSON
// with whitespace until the token limit (4-7 s per answer); a yes/no-only schema returned in ~2 s
// (probe 2026-11-06, .kiro/evidence/README.md).
import { generateText, Output, type LanguageModel } from "ai";
import { z } from "zod";
import { ALLERGENS } from "../../shared/catalog";
import type { Answer, Pending } from "../../shared/conversation";

const YesNo = z.object({ meaning: z.enum(["yes", "no", "unclear"]) });
const Pick = z.object({ meaning: z.enum(["option", "no", "unclear"]), option: z.number().int().min(0).describe("1-based option number; 0 unless meaning is option") });
const Allergies = z.object({ meaning: z.enum(["allergies", "unclear"]), allergens: z.array(z.enum(ALLERGENS)).describe("every allergen named; empty when the shopper has none") });

const RULE = 'Never guess: when in doubt, answer "unclear".';

export async function classifyAnswer(model: LanguageModel, signal: AbortSignal, pending: Pending, question: string, answerText: string): Promise<Answer> {
  const base = { model, abortSignal: signal, prompt: `Question: ${question}\nShopper's answer: ${answerText}` };
  const intro = "You read a shopper's spoken answer to a grocery store assistant's question and say what it means.";
  switch (pending.kind) {
    case "cart_change":
    case "allergy_confirm":
    case "place_order": {
      const { output } = await generateText({ ...base, output: Output.object({ schema: YesNo }), system: `${intro} It is a yes/no question. ${RULE}` });
      return { kind: output.meaning };
    }
    case "choice": {
      const { output } = await generateText({
        ...base,
        output: Output.object({ schema: Pick }),
        system: `${intro} The question lists numbered options. Answer "option" with the number picked (the shopper may name the product instead of the number), "no" if they want none. A plain "yes" without a pick is "unclear". ${RULE}`,
      });
      return output.meaning === "option" ? (output.option >= 1 ? { kind: "option", option: output.option } : { kind: "unclear" }) : { kind: output.meaning };
    }
    case "allergy_question": {
      const { output } = await generateText({
        ...base,
        output: Output.object({ schema: Allergies }),
        system: `${intro} It asks about food allergies. Answer "allergies" and list every allergen named, mapped to: ${ALLERGENS.join(", ")} (gluten counts as wheat; almonds, cashews and walnuts as tree nuts; dairy as milk). If they have none, answer "allergies" with an empty list. Allergies outside this list are ignored. ${RULE}`,
      });
      return output.meaning === "allergies" ? { kind: "allergies", allergens: [...new Set(output.allergens)] } : { kind: "unclear" };
    }
  }
}
