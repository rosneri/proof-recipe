import { type Command } from "./args.js";
export declare const proveCommand: Command;
/** What a script around the command knows better. */
export interface Around {
    /** The app starts with the flow, so it doesn't answer before. */
    startsItself?: boolean;
    /** How to call the command again. */
    called?: string;
    /** The project to record with, for flows that are in several. */
    usual?: string;
}
/** How the person called this, so that what is shown to them can be typed as it is. */
export declare function calledBy(command: string): string;
export declare function prove(typed: string[], around?: Around): Promise<number>;
