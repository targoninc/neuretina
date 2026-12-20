export interface ChoiceQuestion {
  instructions: string;
  options: Record<string, string>;
}
export interface ChoiceAnswer {
  choice: string;
  confidence: number;
  probabilities: Record<string, number>;
}
export interface DecisionModel {
  readonly name: string;
  available(): Promise<boolean>;
  choose(state: string, question: ChoiceQuestion): Promise<ChoiceAnswer>;
}
export class DecisionModelRegistry {
  private readonly models = new Map<string, DecisionModel>();
  register(model: DecisionModel): void {
    this.models.set(model.name, model);
  }
  get(name: string): DecisionModel | undefined {
    return this.models.get(name);
  }
  list(): DecisionModel[] {
    return [...this.models.values()];
  }
  clear(): void {
    this.models.clear();
  }
}
