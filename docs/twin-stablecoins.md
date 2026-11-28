# Twin Stablecoins · referencia técnica

Fuente: material oficial "Hackathon belo · Twin Stablecoins", copiado literal (ver aviso legal al
final). Notas propias marcadas con **[Nota]**.

| Recurso | Detalle |
| --- | --- |
| Tokens | ARGt, BRAt, COLt, PERt, MEXt, CHLt, BOLt |
| Chains | Arbitrum, Base, Polygon, Ethereum y Avalanche |
| Estándar | ERC-20 Upgradeable de OpenZeppelin (beacon proxy); transferencias permissionless |
| Decimals | 18 en todos los tokens |
| Precio de referencia | API pública de belo: `https://api.belo.app/public/price` |
| Logos | `https://assets.twin.finance/media/tokens/32x32/<TICKER>.svg` (ej: `ARGt`) |
| Soporte y acceso a tokens | Se obtienen vía belo |

## API de precios — forma real (verificada 2026-11-27)

**[Nota]** El brief dice "bid, ask y mid por par", pero la respuesta real **no trae `mid`**: hay que
calcularlo como `(bid + ask) / 2`. Los números vienen como **strings** con muchos decimales (usar
decimal, no float, para dinero). 167 pares, sin autenticación.

```json
[{"ask":"1749.99","bid":"1729.99","baseId":"6","quoteId":"2","pairCode":"USDT/ARS","spread":"1.14"}, ...]
```

Pares útiles para Colombia: `USDT/COLt`, `USDC/COLt`, `COLt/ARS`, `COLt/BRAt`, `COLt/MEXt`, etc.
Hay `XAUT` (oro tokenizado), `BTC`, `ETH`, `SOL`. `spread` está en porcentaje.

## Contratos de los tokens

| Token | Arbitrum | Base | Polygon | Ethereum | Avalanche |
| --- | --- | --- | --- | --- | --- |
| ARGt | 0x59863989d080B22476DB95656d0C3CC18be92214 | 0xf016413834E6D1A14F3D628B11D6Ef725a6bdbDD | 0x50464bE58912745447E24EB3bbDedcee10D3E056 | 0x59863989d080B22476DB95656d0C3CC18be92214 | 0x2E4e93eCA2E16E4989b894e188B7F7fC0175703B |
| BRAt | 0xC4ed6Aba5373D78E160F4df39e011F078Be54df8 | 0xFEE29845569570F8e0119291dff77B7b93283aaB | 0x59863989d080B22476DB95656d0C3CC18be92214 | 0xFEE29845569570F8e0119291dff77B7b93283aaB | 0xC4ed6Aba5373D78E160F4df39e011F078Be54df8 |
| COLt | 0xa16d5DB80A45157E0e451750B81FF0CC0b61d558 | 0xD70ad085684b2A9f4B5d54D7BDB2ecA37a273216 | 0x1EA02bA45fC146F534b371c49fBB2a4c86dce93d | 0xf016413834E6D1A14F3D628B11D6Ef725a6bdbDD | 0xe8dbC4680235cCAeFf48e4C0B0EaceeBb89E5e17 |
| PERt | 0x899438713f62B04d6CD8e8709986F7256fB6E3d9 | 0xD09ABA2969B822d66DC4Bc3bB58eE520Bcf9f0C3 | 0x53Bd6E8Af3DA05781afC98729378424f66c9Da52 | 0x6d937FF125CAeb81B33EE166be50f482d61e1466 | 0xa16d5DB80A45157E0e451750B81FF0CC0b61d558 |
| MEXt | 0xb96aA6babCcD738d6644ADd4912fE5eFbEBF5a25 | 0x59863989d080B22476DB95656d0C3CC18be92214 | 0xb9A848a8E1AFf1a16A27F1AD3B66D873d5C38D62 | 0x25DF36D0ec7D26EC791316167A5E949e65c9F8E5 | 0x899438713f62B04d6CD8e8709986F7256fB6E3d9 |
| CHLt | 0xe8dbC4680235cCAeFf48e4C0B0EaceeBb89E5e17 | 0x95ef2370166b250e7CE3b8F236c7e7E9feD12c2e | 0xfa658f62CA6cacaa769035AdBcbeD9Bf75f9f72D | 0x350fc4F9aA8Fd42db5e8a7242E80beaeD76Db7bb | 0xb96aA6babCcD738d6644ADd4912fE5eFbEBF5a25 |
| BOLt | 0x1edF5E61B6a4Fe19FEf3A695328F61aAa07728eA | 0x1d2E8C1Fe82ab2AD8dc43eD98A2F507Dfb5b4995 | 0x20ECA820D3cd00ed9C9f2861Cdf6429baCD8ed55 | 0x619FB742CB2B77361793DAaEBac8017642178a56 | 0x1edF5E61B6a4Fe19FEf3A695328F61aAa07728eA |

Los deploys no son determinísticos: la misma dirección puede ser un token distinto en otra chain
(0x5986...2214 es ARGt en Arbitrum y Ethereum, MEXt en Base y BRAt en Polygon). **Usar siempre la
combinación dirección + chain.**

## Pools (Curve, Arbitrum, pareados con USDT0)
Sirven para convertir entre moneda local y USDT y para cotizar.

| Token | Par | Pool |
| --- | --- | --- |
| ARGt | ARGt/USDT0 | 0x356d349da9add7efb56a35fab939a2c6d852f853 |
| BRAt | BRAt/USDT0 | 0xeef48df5f1c509cd9730774b4e8a4464626ef8d5 |
| COLt | COLt/USDT0 | 0x7d2dffa9e903b8377c96196da424c7965b06bcc3 |
| PERt | PERt/USDT0 | 0x41af8cc0811dd07f167752b821cf5b11dba7ca85 |
| MEXt | MEXt/USDT0 | 0x6edbf3ada7b6d9524c3248955538d573aae449cf |
| CHLt | CHLt/USDT0 | 0xa087f05ecd245476d7844f6eab28d98724696ac2 |
| BOLt | BOLt/USDT0 | 0x9c7809c813bcc67e288c56d5ce5e0225996bfcd2 |

## Vaults (Morpho, Arbitrum)
Permiten integrar crédito en moneda local del lado de quien toma el préstamo.

| Token | Vault | Dirección |
| --- | --- | --- |
| ARGt | ARGt Prime | 0x9Dd3F844747AB78d616BF76DB92756E17A064aDD |
| BRAt | BRAt Prime | 0x207396cbe2f6f50670eaa69584c9f723924c7fe9 |
| COLt | COLt Prime | 0x596FD4C6cAb1aeBCe2a847773Ca87F24349D0c56 |
| PERt | PERt Prime | 0x5eD1aeFACb3B6CCC3F924B1d8915754Ed780266F |
| MEXt | MEXt Prime | 0x3046bc254bD2269eC5C3478692be619441Bb11A5 |
| CHLt | CHLt Prime | 0xb5cd19e8e884e8e0e6dD8eDF54C172BD865A7BAd |
| BOLt | BOLt Prime | 0x8dE92AFea0266A67c451b5AD1318bc0A9d834a7E |

> Pools y vaults son de protocolos de terceros, independientes de Twin. Cualquier rendimiento lo
> determinan esos protocolos, no Twin.

**[Nota]** Las stablecoins **no generan rendimiento** por sí mismas (aviso legal). En este proyecto
los rendimientos se modelan como el producto de rendimientos de Belo, no como estos vaults: el
documento los ubica del lado del crédito ("del lado de quien toma el préstamo"). La explicación
siempre dice de dónde sale el rendimiento y que tiene riesgo.

## Bridges (LayerZero V2, OFT)
Activo hoy solo para **ARGt** entre Arbitrum, Base, Polygon y Ethereum. Otros tokens/rutas: consultar
con mentores antes de integrarlos.

| Chain | Chain ID | LayerZero EID | Adaptador de ARGt |
| --- | --- | --- | --- |
| Arbitrum | 42161 | 30110 | 0x4821FBf47B261F0D52Ba0F941CF67b8648f82691 |
| Base | 8453 | 30184 | 0xe80Af1d12426dB4394b147e04f179a38e7C5Dfe7 |
| Polygon | 137 | 30109 | 0xD70ad085684b2A9f4B5d54D7BDB2ecA37a273216 |
| Ethereum | 1 | 30101 | 0x5Eaa8760c3290eb78A2BE5E33b6696bE42e47DD9 |

Flujo: (1) `approve` de ARGt al adaptador de la chain origen; (2) `quoteSend(SendParam, false)` →
`nativeFee`; (3) `send(SendParam, fee, refundAddress)` enviando `nativeFee` como `value`.
En `SendParam`: `dstEid` = EID de LayerZero (no chain ID); `to` = dirección como bytes32 con ceros a
la izquierda; `amountLD`/`minAmountLD` con 18 decimals; `extraOptions`, `composeMsg`, `oftCmd` = `0x`.

```ts
// TwinBridgeAdapter extends OFTCore (LayerZero V2)
export const BRIDGE_ADAPTER_ABI = [
  {
    inputs: [
      { name: '_sendParam', type: 'tuple', components: [
        { name: 'dstEid', type: 'uint32' }, { name: 'to', type: 'bytes32' },
        { name: 'amountLD', type: 'uint256' }, { name: 'minAmountLD', type: 'uint256' },
        { name: 'extraOptions', type: 'bytes' }, { name: 'composeMsg', type: 'bytes' },
        { name: 'oftCmd', type: 'bytes' } ] },
      { name: '_payInLzToken', type: 'bool' },
    ],
    name: 'quoteSend',
    outputs: [{ name: 'msgFee', type: 'tuple', components: [
      { name: 'nativeFee', type: 'uint256' }, { name: 'lzTokenFee', type: 'uint256' } ] }],
    stateMutability: 'view', type: 'function',
  },
  {
    inputs: [
      { name: '_sendParam', type: 'tuple', components: [
        { name: 'dstEid', type: 'uint32' }, { name: 'to', type: 'bytes32' },
        { name: 'amountLD', type: 'uint256' }, { name: 'minAmountLD', type: 'uint256' },
        { name: 'extraOptions', type: 'bytes' }, { name: 'composeMsg', type: 'bytes' },
        { name: 'oftCmd', type: 'bytes' } ] },
      { name: '_fee', type: 'tuple', components: [
        { name: 'nativeFee', type: 'uint256' }, { name: 'lzTokenFee', type: 'uint256' } ] },
      { name: '_refundAddress', type: 'address' },
    ],
    name: 'send',
    outputs: [
      { name: 'msgReceipt', type: 'tuple', components: [
        { name: 'guid', type: 'bytes32' }, { name: 'nonce', type: 'uint64' },
        { name: 'fee', type: 'tuple', components: [
          { name: 'nativeFee', type: 'uint256' }, { name: 'lzTokenFee', type: 'uint256' } ] } ] },
      { name: 'oftReceipt', type: 'tuple', components: [
        { name: 'amountSentLD', type: 'uint256' }, { name: 'amountReceivedLD', type: 'uint256' } ] },
    ],
    stateMutability: 'payable', type: 'function',
  },
] as const;
```

## Aviso legal (resumen fiel)
Las Twin Stablecoins las emite Twin Finance S.A.S. No son valores, depósitos ni moneda de curso
legal, no están garantizadas por ningún gobierno y **no generan intereses ni rendimientos**. Twin
solo emite; no presta servicios de intercambio, crédito, custodia ni transferencia. Pools, vaults y
demás protocolos son de terceros, se incluyen solo como referencia técnica, y su uso es bajo riesgo
del usuario. Los tokens de prueba se entregan en montos mínimos solo para pruebas técnicas durante
el evento. Nada de esto es oferta pública ni asesoría financiera, de inversión ni legal.
