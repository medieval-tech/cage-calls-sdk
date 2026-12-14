import type { MigrationDeployment } from "./migration.ts";
export type Deployment = MigrationDeployment & {
    chainId: string;
    gacha: string;
    calls: string;
    tokens: string[];
    guardian: string;
    guardianFromBlock: number;
};
export declare const SEPOLIA: Deployment;
