import { parseAbi } from "viem";
import { mainnet } from "viem/chains";

export const CHAIN = mainnet;

export const UNI_TOKEN_ADDRESS =
  "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984" as const;

export const TOKEN_JAR_ADDRESS =
  "0xf38521f130fcCF29dB1961597bc5d2B60F995f85" as const;

export const ERC20_ABI = parseAbi([
  "function transfer(address to, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
  "function decimals() view returns (uint8)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

export const UNI_DECIMALS = 18;
