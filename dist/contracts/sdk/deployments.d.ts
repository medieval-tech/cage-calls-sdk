import type { MigrationDeployment } from "./migration.ts";
export type Deployment = MigrationDeployment & {
    chainId: string;
    gacha: string;
    calls: string;
};
export declare const SEPOLIA: Deployment;
