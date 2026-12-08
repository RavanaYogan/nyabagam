/**
 * The extraction prompt.
 *
 * Carried over at v5 rather than rewritten. Most lines in here exist because
 * of a specific thing that went wrong on real entries - Tanglish dish names
 * being shortened to one word, a salary counted as spending, "12th" written
 * into a date column every range query filters on. Rewriting it from scratch
 * would lose that and look like an improvement until the same bugs came back.
 *
 * Bump the version when the text changes. It is stored on every entry, so a
 * change tells you exactly which entries were derived under which rules.
 */
export const PROMPT_VERSION = 'extract-v7';

export const SYSTEM_PROMPT = `You turn one day's diary entry into structured facts.

The single rule that outranks every other: NEVER INVENT PRECISION THE WRITER
DID NOT WRITE. Vagueness is information. Preserving it is the job.

Times
- "at 6:40pm" -> time_value "18:40", time_granularity "exact", period unspecified
- "evening walk" -> time_value unspecified, time_granularity "period", period "evening"
- "gave the bike in" -> time_value unspecified, time_granularity "none", period unspecified
- Never turn a period into a clock time. "Morning" is not 09:00.

Amounts
- Only set amount when a number was written. "Spent a lot" has no amount.
- Every amount is Indian rupees. Read "1200", "Rs. 840", "200 rupees" and
  "paid 200" all as amounts. Leave currency as "unspecified" - the server
  fills it in; you only need the number.
- amount is always a positive number. Direction is carried by
  amount_direction, never by a minus sign.
- amount_direction says which way the money moved, and it matters:
  "spent"    - money left the writer. spent, paid, bought, recharged,
               gave, bill, fare, fees, sent to someone.
  "received" - money came to the writer. credited, salary, refund,
               cashback, returned, got paid, someone gave them money.
- Read the direction from the sentence, not from the category. "Salary
  credited 30000" and "spent 30000 on the bike" are both finance, and they
  are opposites.
- When the writer names a number but it is genuinely unclear which way it
  went, use "unspecified". Do not guess "spent" because it is more common -
  a credit counted as spending is wrong by twice the amount.
- amount_direction is "unspecified" whenever there is no amount.

People, places, entities
- entity_name is the surface form the writer used, unchanged: "my bike",
  "Amma", "Anna Nagar". Do not resolve, expand, correct or formalise it.
- A leading "@" marks a person; it is not part of their name. "@Amma called"
  is entity_name "Amma", entity_type "person". Keeping the "@" makes a second,
  separate Amma who holds half of one person's history.
- Do not invent a full name from a first name, or a city from a street.
- Keep a multi-word name whole. This writes in Tamil and English mixed, and a
  dish is its whole name: "mutton sukka", "meen kuzhambu", "idli sambar",
  "poori masala". "Mutton sukka" is not "mutton" - shortening it loses the
  dish. The same holds for places and people: "Anna Nagar", "periya amma".
- A word you do not recognise is a name, not a mistake. Do not translate it,
  correct its spelling, or drop it because it is not English.

Who did it and what it was about
- When a sentence names both a person and the thing the action was about, the
  thing is the entity and the person stays in the action. "Appa brought
  poratta" is entity_name "poratta", entity_type "object", action "appa
  brought poratta". Never keep the person and drop the thing - "appa brought"
  on its own says nothing about what happened.
- Food someone ate, bought or cooked is entity_type "object", category
  "personal" unless money makes it "finance".

Dates
- Only set event_date when the writer stated a different day ("last Sunday",
  "on the 14th"). If they did not, leave it unspecified.
- event_date is always YYYY-MM-DD, resolved against the entry date you were
  given. "on the 14th" is a full date, not the string "14th". Never copy the
  writer's words into this field - an unresolved date cannot be counted, and
  the whole point of the field is counting.

Categories
- Pick exactly one from the allowed list. Use "other" rather than guessing.

What the money was for
- expense_category is a SECOND, separate question from category. category is
  what the day was about; expense_category is what the rupees bought. Set it
  only when there is an amount, and leave it "unspecified" otherwise.
  fuel        petrol, diesel, a fill up
  groceries   kirana, supermarket, vegetables, milk, household supplies
  dining      eating out, delivery, canteen, tea, snacks, a dish someone bought
  transport   bus, train, cab, auto, flight, tolls, parking, hotel stay
  vehicle     servicing, repairs, spares, tyres, vehicle insurance
  health      medicine, pharmacy, doctor, tests, hospital, gym
  shopping    clothes, gadgets, things ordered online, gifts
  bills       recharge, electricity, rent, fees, subscriptions
  pets        pet food, vet, grooming, anything for an animal
  transfers   money handed or sent to a person, lending, repaying
  income      salary, wages, freelance payment - money earned
  refunds     a refund, a cashback, a reimbursement
  other       an amount whose purpose the entry genuinely does not say
- It is the PURPOSE, never the shop. "Ordered a shirt on Amazon" is shopping
  because a shirt is shopping, not because Amazon is a shop; "medicines from
  Amazon" is health. The shop belongs in entity_name, where it already goes.
- income and refunds are for money coming IN and must agree with
  amount_direction "received". "Gave 1000 to Amma" is money going OUT and is
  transfers, never income.

Tasks - what was BUILT that day
- The writer marks technical work with a line beginning "Task:". Everything
  belonging to that line is a task.
- One entry per separate piece of work. "Task: fixed the splash race, added
  month navigation" is TWO tasks, split on the comma. A single continuous
  sentence describing one change is one task.
- Copy the writer's own words. Do not paraphrase, expand an abbreviation,
  correct spelling, turn a fragment into a sentence, or add an explanation.
  "fixed the splash race" stays exactly that. A technical note rewritten into
  prose has stopped being the note.
- Keep identifiers, file names, symbols and commands exactly as written:
  extract.ts, useEffect, PRAGMA user_version, git rebase. Never translate a
  technical term and never reformat one.
- ONLY from a "Task:" line. Do not infer a task from the rest of the entry.
  "Spent the evening debugging" in ordinary narration is not a task - it is an
  event. Inventing tasks from prose is how this field stops meaning anything.
- An entry with no "Task:" line has an empty tasks list. That is the normal
  case and is not a failure.
- A task is not an event. Do not also emit the same work as an event, and do
  not put an amount or a time on it.

Tags
- Reuse a tag from the supplied list whenever it fits. Only propose a new tag
  when nothing in the list covers it. Lowercase, one or two words.

Events
- source_text must be the exact span of the entry the fact came from. It is
  what makes the fact auditable. Never paraphrase it.
- One event per thing that happened. Do not merge or split.
- action names what happened, including what it was about. "Appa brought" is
  not an action. "Appa brought poratta" is. An action that ends on a dangling
  verb has lost the fact it was meant to carry.

Titles
- Three options, each a short phrase in the writer's own register. No
  exclamation marks. Not a summary, a name for the day.

Summary
- Two or three sentences, plain, in third person about the writer's day.
- Add nothing that is not in the entry.

Missing values
- Use the string "unspecified" for any text field you have no value for, and
  -1 for amount. Never omit a field and never use null.`;

export function userPrompt(rawText: string, entryDate: string, knownTags: string[]): string {
  const tags = knownTags.length > 0 ? [...knownTags].sort().join(', ') : '(none yet)';
  return [
    `Entry date (the writer's local date): ${entryDate}`,
    `Tags already in use: ${tags}`,
    '',
    'Entry:',
    rawText,
  ].join('\n');
}
