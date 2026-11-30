export class AgreementSignature {
  public readonly signatureSvg: string;
  public readonly signerName?: string;
  public readonly signedAt: Date;

  constructor(signatureSvg: string, signerName?: string, signedAt?: Date) {
    if (!signatureSvg || typeof signatureSvg !== 'string' || !signatureSvg.trim()) {
      throw new Error('Signature data cannot be empty.');
    }

    this.signatureSvg = signatureSvg.trim();
    this.signerName = signerName?.trim();
    this.signedAt = signedAt ? new Date(signedAt) : new Date();
  }

  public toJSON() {
    return {
      signatureSvg: this.signatureSvg,
      signerName: this.signerName,
      signedAt: this.signedAt.toISOString()
    };
  }
}
