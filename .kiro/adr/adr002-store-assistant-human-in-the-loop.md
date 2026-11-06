# ADR 002: Store assistant proposes, code confirms (human in the loop)

Status: Accepted for phase 1 (2026-11-05), based on spike 02a.

## Context
PRD01 D15: every cart change must be confirmed by the shopper with yes or no; ambiguous requests get numbered options. Accuracy is the top priority (D12). LLMs sometimes skip tools, guess, or claim actions they did not take (spike 02a findings 2-5).

## Decision
1. The LLM gets only read tools (search_catalog, read_cart) and proposal tools (propose_cart_change, propose_choice). No tool changes the cart.
2. A proposal ends the model's turn. The spoken question ("Add 2 of Sunny Farm Roma Tomatoes, $6.98? Say yes or no.") is written by code, not by the model.
3. While something is pending, the shopper's next words are handled by code first: yes applies, no cancels, "option two" turns a choice into a yes/no question, anything unclear re-asks. No LLM call on these turns.
4. The cart changes in exactly one pure function (applyConfirmation). This is the property to test with Kiro PBT: for any state and any utterance, the cart changes only when a change is pending and the utterance is a yes.
5. Code guards around the model:
   - Ambiguity guard: if the shopper's words match several products and do not name one uniquely, offer options even if the model picked one.
   - Empty-reply guard: if the model says nothing, speak the facts from the last search.
   - Current cart is included in the model's context every turn.

## Consequences
- Safety does not depend on which model we use: 0 unconfirmed cart changes in 700 eval turns across 5 models.
- Some turns cost no LLM call at all (yes/no/options).
- Remaining model errors make the store assistant less helpful (it asks in its own words, then "yes" has nothing to confirm) but never wrong about the cart.

## Alternatives considered
- Let the LLM call add_to_cart after asking: rejected, the model could add without a yes.
- Confirm through a second LLM call: rejected, slower and still a model judgement.

## Update 2026-11-05 (PRD01 D49)

The user chose to let the model decide what an answer means (yes, no, an option number, or unclear) instead of fixed word lists. Rule 3 above changes: the model classifies the answer; code still applies the change, only through the cart reducer, and only after a yes. After 2 unclear answers the question is cancelled. Cost: one extra model call on answer turns (about 1-2 s). The safety property (the cart changes only after a yes) stays and is tested with Kiro property-based tests.
