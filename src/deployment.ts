/** The variable with the address of a deployment. */
export function addressName(against: string): string {
  return `PROOF_${against.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_URL`;
}
