import { Address } from '../valueObjects/Address';

export class Property {
  constructor(
    public readonly id: string,
    public readonly customerId: string,
    public readonly address: Address,
    public readonly createdAt: Date = new Date()
  ) {}
}
