/**
 * Addresses as they are written down: the path and the names of the parameters. Never a value, a
 * sign-in, or the part after "#", unless the flow says a parameter is safe to show.
 */
/** Whether a word is random letters and digits, such as a key, and not something a person wrote. */
export declare function looksRandom(word: string): boolean;
export type Addresses = (text: string) => string;
/** One rule for every text: `shown` names the parameters whose values may be read. */
export declare function addressRule(shown?: Iterable<string>): Addresses;
/** The values an address carries: what `addressRule` leaves out, with what it is. */
export declare function carriedBy(url: string, shown?: Iterable<string>): {
    value: string;
    name: string;
}[];
/** Whether a field with this name holds something to keep: `apiKey`, `card_cvc`, `PASSWORD`. */
export declare function namesSecret(name: string): boolean;
