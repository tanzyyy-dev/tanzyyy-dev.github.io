import { hacktempo } from './hacktempo';
import { heroNeverWins } from './hero-never-wins';
import { shotokuChallenge } from './shotoku-challenge';
import { ukabeteAsobo } from './ukabete-asobo';
import type { Game } from '../../types';

export const games: Game[] = [shotokuChallenge, ukabeteAsobo, heroNeverWins, hacktempo];
