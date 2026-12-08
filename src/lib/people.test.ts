import { describe, expect, it } from 'vitest';

import { picturedFirst } from '@/lib/people';

type Person = { name: string; face: boolean };

const has = (person: Person) => person.face;

describe('the order faces are shown in', () => {
  it('puts everyone with a picture first', () => {
    const people: Person[] = [
      { name: 'Amma', face: false },
      { name: 'Appa', face: true },
      { name: 'Kavya', face: false },
      { name: 'Chinnamma', face: true },
    ];
    expect(picturedFirst(people, has).map((person) => person.name)).toEqual([
      'Appa',
      'Chinnamma',
      'Amma',
      'Kavya',
    ]);
  });

  it('keeps the order it was given inside each group', () => {
    // That order is the count the database sorted by. Re-sorting here would
    // replace "who comes up most" with "who happens to have a photograph".
    const people: Person[] = [
      { name: 'first', face: true },
      { name: 'second', face: true },
      { name: 'third', face: false },
      { name: 'fourth', face: false },
    ];
    expect(picturedFirst(people, has).map((person) => person.name)).toEqual([
      'first',
      'second',
      'third',
      'fourth',
    ]);
  });

  it('leaves a list alone when nobody has a picture', () => {
    const people: Person[] = [
      { name: 'Amma', face: false },
      { name: 'Appa', face: false },
    ];
    expect(picturedFirst(people, has).map((person) => person.name)).toEqual(['Amma', 'Appa']);
  });

  it('leaves a list alone when everybody does', () => {
    const people: Person[] = [
      { name: 'Amma', face: true },
      { name: 'Appa', face: true },
    ];
    expect(picturedFirst(people, has).map((person) => person.name)).toEqual(['Amma', 'Appa']);
  });

  it('has nothing to order in an empty diary', () => {
    expect(picturedFirst([], has)).toEqual([]);
  });
});
