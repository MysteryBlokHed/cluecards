import { describe, it, expect } from 'vitest';

import { infer, probabilities } from '../../inference/pkg/inference.js';
import SETS from '../src/lib/sets.js';

import { randomGames } from './states/';
import type { Known, Suggestion } from '../src/lib/types.js';
import type { TestData } from './utils.js';

// Clue set category sizes, used to bound the murder-triple keys
const SUSPECTS = 6;
const WEAPONS = 6;
const ROOMS = 9;

describe('probabilities smoke test', () => {
    it('produces a valid murder-triple occurrence map for fixture 1', () => {
        const { players, playerCardCounts, knowns, suggestions, firstIsSelf } = (
            randomGames[0] as TestData
        ).input;

        const [hands] = infer(
            suggestions,
            knowns,
            players,
            playerCardCounts,
            SETS.Clue,
            firstIsSelf,
        );

        const probs = probabilities(
            suggestions,
            SETS.Clue,
            hands,
            playerCardCounts,
            firstIsSelf,
            knowns,
        ) as Map<[number, number, number], number>;

        // Check that results are roughly the right shape
        expect(probs).toBeInstanceOf(Map);
        expect(probs.size).toBeGreaterThan(0);

        const seen = new Set<string>();
        for (const [triple, count] of probs.entries()) {
            // Key is a length-3 array of in-bounds numbers
            expect(Array.isArray(triple)).toBe(true);
            expect(triple).toHaveLength(3);

            const [suspect, weapon, room] = triple;
            for (const n of triple) {
                expect(Number.isInteger(n)).toBe(true);
            }
            expect(suspect).toBeGreaterThanOrEqual(0);
            expect(suspect).toBeLessThan(SUSPECTS);
            expect(weapon).toBeGreaterThanOrEqual(0);
            expect(weapon).toBeLessThan(WEAPONS);
            expect(room).toBeGreaterThanOrEqual(0);
            expect(room).toBeLessThan(ROOMS);

            // Value is a positive weight
            expect(count).toBeGreaterThan(0);

            // Keys are unique triples
            const key = triple.join(',');
            expect(seen.has(key)).toBe(false);
            seen.add(key);
        }
    });
});

describe('probabilities likelihood weighting', () => {
    // Suspects/weapons/rooms are indexed as in the Clue set: S = 0, W = 1, R = 2
    const innocent = (player: number, cardType: number, card: number) =>
        ({ type: 'innocent', player, cardType, card, source: 0 }) as Known;

    // Player 0 is us. Every card is placed except w0, w1 and r8.
    // Player 1 and player 2 each have one unknown card.
    // s5 and r0 are the murder suspect and room (no one holds them),
    // and the murder weapon is either w0 or w1.
    const knowns: Known[] = [
        // Us
        innocent(0, 0, 1),
        innocent(0, 0, 2),
        innocent(0, 1, 2),
        innocent(0, 1, 3),
        innocent(0, 2, 1),
        innocent(0, 2, 2),
        // Player 1 (also holds s0, shown below)
        innocent(1, 0, 3),
        innocent(1, 1, 4),
        innocent(1, 2, 3),
        innocent(1, 2, 4),
        // Player 2
        innocent(2, 0, 4),
        innocent(2, 1, 5),
        innocent(2, 2, 5),
        innocent(2, 2, 6),
        innocent(2, 2, 7),
    ];

    const suggestions = [
        // Nobody has s5 or r0
        {
            player: 0,
            cards: [5, 2, 0],
            responses: [
                { player: 1, cardType: -2, card: -1 },
                { player: 2, cardType: -2, card: -1 },
            ],
        },
        // We suggest s0, w1, r1, and player 1 shows us s0
        {
            player: 0,
            cards: [0, 1, 1],
            responses: [{ player: 1, cardType: 0, card: 0 }],
        },
    ] as Suggestion[];

    it('down-weights deals where the shower could have shown another card', () => {
        const playerCardCounts = [6, 6, 6];
        const [hands] = infer(suggestions, knowns, 3, playerCardCounts, SETS.Clue, true);
        const probs = probabilities(
            suggestions,
            SETS.Clue,
            hands,
            playerCardCounts,
            true,
            knowns,
        ) as Map<[number, number, number], number>;

        const weights = new Map(
            [...probs.entries()].map(([triple, weight]) => [triple.join(','), weight]),
        );

        // The four deals of {w0, w1, r8} to players 1 and 2's unknown slots:
        //   w1 murder: P1 w0, P2 r8 (weight 1); P1 r8, P2 w0 (weight 1)
        //   w0 murder: P1 w1, P2 r8 (weight 1/2, since P1 could have shown w1 instead of s0);
        //              P1 r8, P2 w1 (weight 1)
        // Counting deals equally would give 50/50 instead of 3/7 vs. 4/7.
        expect(weights).toEqual(
            new Map([
                ['5,0,0', 1.5],
                ['5,1,0', 2],
            ]),
        );
    });

    it('does not weight responses whose card was only inferred', () => {
        const amended = structuredClone(suggestions);
        amended[1].responses[0].source = 2; // RevealMethod.InferSuggestion

        const playerCardCounts = [6, 6, 6];
        const [hands] = infer(amended, knowns, 3, playerCardCounts, SETS.Clue, true);
        const probs = probabilities(
            amended,
            SETS.Clue,
            hands,
            playerCardCounts,
            true,
            knowns,
        ) as Map<[number, number, number], number>;

        const weights = new Map(
            [...probs.entries()].map(([triple, weight]) => [triple.join(','), weight]),
        );
        expect(weights).toEqual(
            new Map([
                ['5,0,0', 2],
                ['5,1,0', 2],
            ]),
        );
    });
});
