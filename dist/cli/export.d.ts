import type { Browser } from "@playwright/test";
import { type Command } from "./args.js";
export declare const exportCommand: Command;
export declare function browserForVideos(): Promise<Browser>;
export declare function exportPlayer(typed: string[]): Promise<number>;
