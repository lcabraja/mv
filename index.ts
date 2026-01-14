#!/usr/bin/env bun

import { readdir, rename } from "node:fs/promises";
import { createInterface } from "node:readline";

interface RenameOperation {
  from: string;
  to: string;
}

function printUsage(): void {
  console.log(`Usage: mv <source-pattern> <dest-pattern> [-y]

Arguments:
  source-pattern  Regex pattern to match files (e.g. "./(\d{1,2})-(\w{3}).mov")
  dest-pattern    Replacement pattern with $1, $2, etc. (e.g. "./$2-$1.mov")
  -y              Auto-accept without confirmation

Example:
  mv "./(\d{1,2})-(\w{3}).mov" "./$2-$1.mov" -y`);
}

function parseArgs(): { sourcePattern: string; destPattern: string; autoAccept: boolean } | null {
  const args = Bun.argv.slice(2);
  
  const autoAccept = args.includes("-y");
  const patterns = args.filter(arg => arg !== "-y");
  
  if (patterns.length !== 2) {
    return null;
  }
  
  return {
    sourcePattern: patterns[0]!,
    destPattern: patterns[1]!,
    autoAccept,
  };
}

function stripLeadingDotSlash(path: string): string {
  return path.startsWith("./") ? path.slice(2) : path;
}

function computeRenames(files: string[], sourcePattern: string, destPattern: string): RenameOperation[] {
  const cleanSource = stripLeadingDotSlash(sourcePattern);
  
  let regex: RegExp;
  try {
    regex = new RegExp(`^${cleanSource}$`);
  } catch {
    console.error(`Invalid regex pattern: ${sourcePattern}`);
    process.exit(1);
  }
  
  const operations: RenameOperation[] = [];
  
  for (const file of files) {
    const match = file.match(regex);
    if (match) {
      let newName = stripLeadingDotSlash(destPattern);
      
      for (let i = 1; i < match.length; i++) {
        newName = newName.replace(new RegExp(`\\$${i}`, "g"), match[i]!);
      }
      
      if (file !== newName) {
        operations.push({ from: file, to: newName });
      }
    }
  }
  
  return operations;
}

function formatTable(operations: RenameOperation[]): string {
  const termWidth = process.stdout.columns || 80;
  const arrow = " -> ";
  const maxFromLen = Math.max(...operations.map(op => op.from.length));
  const maxToLen = Math.max(...operations.map(op => op.to.length));
  
  const minTableWidth = maxFromLen + arrow.length + maxToLen;
  const useWideFormat = minTableWidth <= termWidth - 4;
  
  if (useWideFormat) {
    const fromColWidth = Math.max(maxFromLen, "Current".length);
    const toColWidth = Math.max(maxToLen, "New".length);
    
    const lines: string[] = [];
    lines.push(`${"Current".padEnd(fromColWidth)}    ${"New"}`);
    lines.push(`${"-".repeat(fromColWidth)}  ${"-".repeat(toColWidth)}`);
    
    for (const op of operations) {
      lines.push(`${op.from.padEnd(fromColWidth)}${arrow}${op.to}`);
    }
    
    return lines.join("\n");
  } else {
    const lines: string[] = [];
    for (const op of operations) {
      lines.push(`${op.from}`);
      lines.push(`  -> ${op.to}`);
      lines.push("");
    }
    return lines.join("\n");
  }
}

async function promptConfirmation(count: number): Promise<boolean> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  
  return new Promise((resolve) => {
    rl.question(`\nRename ${count} file${count === 1 ? "" : "s"}? [y/N] `, (answer) => {
      rl.close();
      resolve(answer.toLowerCase() === "y" || answer.toLowerCase() === "yes");
    });
  });
}

async function performRenames(operations: RenameOperation[]): Promise<void> {
  for (const op of operations) {
    await rename(op.from, op.to);
    console.log(`Renamed: ${op.from} -> ${op.to}`);
  }
  console.log(`\nSuccessfully renamed ${operations.length} file${operations.length === 1 ? "" : "s"}.`);
}

async function main(): Promise<void> {
  const parsed = parseArgs();
  
  if (!parsed) {
    printUsage();
    process.exit(1);
  }
  
  const { sourcePattern, destPattern, autoAccept } = parsed;
  
  const entries = await readdir(".", { withFileTypes: true });
  const files = entries.filter(e => e.isFile()).map(e => e.name);
  
  const operations = computeRenames(files, sourcePattern, destPattern);
  
  if (operations.length === 0) {
    console.log("No files match the pattern.");
    process.exit(0);
  }
  
  if (autoAccept) {
    await performRenames(operations);
  } else {
    console.log(formatTable(operations));
    const confirmed = await promptConfirmation(operations.length);
    
    if (confirmed) {
      await performRenames(operations);
    } else {
      console.log("Aborted.");
    }
  }
}

main();
