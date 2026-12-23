// Simutrans pak128 buildings, imported at their native resolution as high-detail
// sprites (density 2: one pak128 tile spans 2 × 2 CommitCity tiles). Each entry
// names the building object in its .dat file; import.ts composes view 0 from the
// images that object lists. Generated from a curated list; edit by hand freely.
import type { Family } from "../../src/core/assets";

export interface SimutransSpec {
  model: string;
  family: Family;
  /** The .dat file, relative to the pak's repository root. */
  dat: string;
  /** The building object's name= in that file. */
  name: string;
  /** sha256 of every image file the object uses. */
  images: Record<string, string>;
  authors: string[];
  /**
   * Lifts near-black neutral greys (a roof drawn almost black) to this colour's
   * shade, keeping the source's texture: pixels with every channel below 48 and
   * channels within 6 of each other.
   */
  lift?: [number, number, number];
}

export const PAK128 = {
  id: "pak128",
  title: "Simutrans pak128",
  page: "https://github.com/simutrans/pak128",
  url: "https://raw.githubusercontent.com/simutrans/pak128/master/",
  license: "Artistic-2.0",
  buildings: [
    {
      model: "pkr0002",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_00_02.dat",
      name: "RES_00_02",
      images: {
        "res_00_02.png": "b21e38f1bc0f5dfb9eca1731097f6b71bc4d5c8f647f3aecb46e107449e22a00",
      },
      authors: ["Hajo", "Flor Wauters"],
    },
    {
      model: "pkr0007",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_00_07.dat",
      name: "RES_00_07",
      images: {
        "res_00_07.png": "421f7f4f714e7c49656f041d83e0ea1d84144a5e7b772c64a860ff6e4d2b03ff",
      },
      authors: ["Napik"],
    },
    {
      model: "pkr0008",
      family: "residential",
      dat: "cityhouses/res/res_00_08.dat",
      name: "RES_00_08",
      images: {
        "res_00_08.png": "c76ad1042448ddfd5937139731c48868259c4f92d8553587f3c6b142ec4bef23",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0013",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_00_13.dat",
      name: "RES_00_13",
      images: {
        "res_00_13.png": "40f4ca1e01ad3b3d6ddc33a5bb3bbc652bce082cbf9aacf8c98403475cc602e5",
      },
      authors: ["Napik"],
    },
    {
      model: "pkr0014",
      family: "residential",
      dat: "cityhouses/res/res_00_14.dat",
      name: "RES_00_14",
      images: {
        "res_00_14.png": "6c5e6de1cd42b2596726c405fce1ab2d145f947d411c6969bca8b125da8d5499",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0015",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_00_15.dat",
      name: "RES_00_15",
      images: {
        "res_00_15.png": "3accbdcdc039461bc4cc319def3bab3fefc81a923d09f51559c370477871706a",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0017",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_00_17.dat",
      name: "RES_00_17",
      images: {
        "res_00_17.png": "3f67a5698bf8ce14b7e28837c0a5d4c9a423cb4e47744fcbe419a1f7bf13b522",
      },
      authors: ["Hajo", "Flor Wauters"],
    },
    {
      model: "pkr0018",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_00_18.dat",
      name: "RES_00_18",
      images: {
        "res_00_18.png": "95b12f77a7d579b043247302acc2811e1b57ff6a226d89d140363cc5c895cd27",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkr0019",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_00_19.dat",
      name: "RES_00_19",
      images: {
        "res_00_19.png": "feba3ab5433d8d23fe22748976d4fb321ae82ac927927b0f295bd57baa927978",
      },
      authors: ["Hajo"],
    },
    {
      model: "pkr0020",
      family: "residential",
      dat: "cityhouses/res/res_00_20.dat",
      name: "RES_00_20",
      images: {
        "res_00_20.png": "8de4035924b65137660b42b0020248cfe60bccf8d62ad94fb1a0e41ea89c08a2",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0103",
      family: "residential",
      dat: "cityhouses/res/res_01_03.dat",
      name: "RES_01_03",
      images: {
        "res_01_03.png": "d9a1e203f60ef88c5af7fc796131c7c02f9a740d2cb4732530a419feccb63da0",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0104",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_01_04.dat",
      name: "RES_01_04",
      images: {
        "res_01_04.png": "1fd3ab66147b3cef569a75e78d52679c67499d43df5a1d002b0a5d4354df552e",
      },
      authors: ["O. Zarevucky"],
    },
    {
      model: "pkr0110",
      family: "residential",
      dat: "cityhouses/res/res_01_10.dat",
      name: "RES_01_10",
      images: {
        "res_01_10.png": "68862136eea4845e7b51335e44b4e59848a15b06251c14e60083dd35ff52c4c8",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0113",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_01_13.dat",
      name: "RES_01_13",
      images: {
        "res_01_13.png": "6e0b676bb12e1cb9fe5ecd58906a6c0b3384111cd6b032bc12f30ae929cf5495",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0114",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_01_14.dat",
      name: "RES_01_14",
      images: {
        "res_01_14.png": "c16127f182a25dcd90c6a8265fe1b3e72c3fc01c8d96d5c1d06742bc0f2cbec3",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0115",
      family: "residential",
      dat: "cityhouses/res/res_01_15.dat",
      name: "RES_01_15",
      images: {
        "res_01_15.png": "83f8674d653ef578a168e32ab2e7ca00420635183a09c49627e5f82403247a84",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0117",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_01_17.dat",
      name: "RES_01_17",
      images: {
        "res_01_17.png": "3ca067badc0b91bc606c49a504479cf92bc1d752c99e7ec9205106fdf561a1e8",
      },
      authors: ["Hajo"],
    },
    {
      model: "pkr0118",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_01_18.dat",
      name: "RES_01_18",
      images: {
        "res_01_18.png": "60bf4fa0faeca4a1b8eb8df18b022a260a4f1ded2469a2537c47ab3dcf4873c1",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkr0119",
      family: "residential",
      dat: "cityhouses/res/res_01_19.dat",
      name: "RES_01_19",
      images: {
        "res_01_19.png": "23d0ccf9d93554848f0806d0e5545457e5121971c44720c5b4d1287a3824fd6f",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0122",
      family: "residential",
      dat: "cityhouses/res/res_01_22.dat",
      name: "RES_01_22",
      images: {
        "res_01_22.png": "10c299925cf84a69b13422eb7ec2f8ff53776277426753f9994271d06185ce09",
      },
      authors: ["James Starr", "Fabio Gonella"],
    },
    {
      model: "pkr0205",
      family: "residential",
      dat: "cityhouses/res/res_02_05.dat",
      name: "RES_02_05",
      images: {
        "res_02_05.png": "7e5c88c0f8b958a2f48895d8b7ba1a23c82c1a58dd934326e301707f05a98cf7",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0209",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_02_09.dat",
      name: "RES_02_09",
      images: {
        "res_02_09.png": "4639a7f90722534004d3651a4eb4c8b218d5a69f5245f0551f84f698fd218e2d",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkr0210",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_02_10.dat",
      name: "RES_02_10",
      images: {
        "res_02_10.png": "b2ac28ba77fa943c22ca8525643c27fba28d1e754be33d795722668071513a85",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0213",
      family: "residential",
      dat: "cityhouses/res/res_02_13.dat",
      name: "RES_02_13",
      images: {
        "res_02_13.png": "1ad0944ac0cb6eda2e9564669c3e2ef79f5e6102156ec090882dfe520f85ef9c",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0214",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_02_14.dat",
      name: "RES_02_14",
      images: {
        "res_02_14.png": "6e55ec8ee4be850697753e9294f2c1c2821f599e9d5c45bd3155e7f25f62c458",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0215",
      family: "residential",
      dat: "cityhouses/res/res_02_15.dat",
      name: "RES_02_15",
      images: {
        "res_02_15.png": "6406fcb6e2fd626ba5dfb79243fbba9002eb7d727cc462a5f4230a6a6a398c3b",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0216",
      family: "residential",
      dat: "cityhouses/res/res_02_16.dat",
      name: "RES_02_16",
      images: {
        "res_02_16.png": "c044f876e06c8adf5f8f0fc84fdc1ecb93247608790d38ca4642d5322e6981fd",
      },
      authors: ["MHz", "Fabio Gonella", "Sarlock"],
    },
    {
      model: "pkr0217",
      family: "residential",
      dat: "cityhouses/res/res_02_17.dat",
      name: "RES_02_17",
      images: {
        "res_02_17.png": "82c11dfd3afef532eb66a90d6c5852dfa5b827f664a809832a9d372d374235a7",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0218",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_02_18.dat",
      name: "RES_02_18",
      images: {
        "res_02_18.png": "f1a77719d54ec1bf7b01703361fecc51558e42ff042ab70277006e17255a5fb6",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0220",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_02_20.dat",
      name: "RES_02_20",
      images: {
        "res_02_20.png": "a758435cb299ff5acfad9bbe0baabff53c58c7fdc4f2bd810672fdf9f48a2bd5",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0221",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_02_21.dat",
      name: "RES_02_21",
      images: {
        "res_02_21.png": "845519920d19d5147f24b781d78f205b685157798a68e5dca539ec54d883875c",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0222",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_02_22.dat",
      name: "RES_02_22",
      images: {
        "res_02_22.png": "eca989b946aca86f6d70a618b42fc03b1c97880018b6bc6fe3bb4439947c9ce8",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0310",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_03_10.dat",
      name: "RES_03_10",
      images: {
        "res_03_10.png": "451bec0e2a5149e88fe6c96c4843ee861c24ce7dc021101b243af35c10c705d5",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0313",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_03_13.dat",
      name: "RES_03_13",
      images: {
        "res_03_13.png": "87de40e13c9be6c0f4976359e7696e0793165d9d85fcf7d6bdcecf7492cbb4af",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0314",
      family: "residential",
      dat: "cityhouses/res/res_03_14.dat",
      name: "RES_03_14",
      images: {
        "res_03_14.png": "6ffd0ee5dd37a07cd8c3241023ba804a8b108ad9b5bebf9f9d3371fbdde6ecb4",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0315",
      family: "residential",
      dat: "cityhouses/res/res_03_15.dat",
      name: "RES_03_15",
      images: {
        "res_03_15.png": "df861880359b6c9a1500da186535200c58041986a1ae070e28207136a443e76f",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0316",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_03_16.dat",
      name: "RES_03_16",
      images: {
        "res_03_16.png": "e4077bfd3be4ea73d24eb31c93d60dca47eb76f9a151ced2b1c48deabb7bd67e",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0319",
      family: "residential",
      dat: "cityhouses/res/res_03_19.dat",
      name: "RES_03_19",
      images: {
        "res_03_19.png": "c810f19368ef7b8ccc956b75fc60311aac88f74fa2d5d417f2b4a7fddb4a3446",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0320",
      family: "residential",
      dat: "cityhouses/res/res_03_20.dat",
      name: "RES_03_20",
      images: {
        "res_03_20.png": "f4c8bc7911899f36e4f8f374567b796444c48bb49dd4461aa2783d1d996c1a68",
      },
      authors: ["Rmax500", "Fabio Gonella"],
    },
    {
      model: "pkr0322",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_03_22.dat",
      name: "RES_03_22",
      images: {
        "res_03_22.png": "4e0f0862f3229e292a152a7b44cb0fa09c0e6153b12ab1f7c5617f6992e39ca4",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0505",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_05_05.dat",
      name: "RES_05_05",
      images: {
        "res_05_05.png": "2e9270779b1e93f29986634fb93d88d23e086443dfe8d75e8e671cf5cf4d1534",
      },
      authors: ["Patrick"],
      // Its roof is drawn near-black: slate grey instead (04.2 review).
      lift: [92, 98, 108],
    },
    {
      model: "pkr0507",
      family: "residential",
      dat: "cityhouses/res/res_05_07.dat",
      name: "RES_05_07",
      images: {
        "res_05_07.png": "20335d9cccd611002df25dd265891a004633119cd20777d5f56704c48bc0fd72",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0509",
      family: "residential",
      dat: "cityhouses/res/res_05_09.dat",
      name: "RES_05_09",
      images: {
        "res_05_09.png": "6438c1a1bee51249ca0c45ff013685d6dc514f03018036218e31e84f49210c78",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0514",
      family: "residential",
      dat: "cityhouses/res/res_05_14.dat",
      name: "RES_05_14",
      images: {
        "res_05_14.png": "dee66f0f3381750811fbfcb7fec6622d9594f191178d76bb7fa8e1c3a110d59b",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0515",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_05_15.dat",
      name: "RES_05_15",
      images: {
        "res_05_15.png": "b043e22482828c97699281ae8b078150ade5627396c9750231c80aebf7d9ff41",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0517",
      family: "residential",
      dat: "cityhouses/res/res_05_17.dat",
      name: "RES_05_17",
      images: {
        "res_05_17.png": "fae5985178872b446d5b181fc252967b1191b410411ba30a93a2ad18261bde4b",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0518",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_05_18.dat",
      name: "RES_05_18",
      images: {
        "res_05_18.png": "215daba4055fc67a392005992d371e35f552901ef96ac336bf280e2dab13b0f8",
      },
      authors: ["Napik"],
    },
    {
      model: "pkr0520",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_05_20.dat",
      name: "RES_05_20",
      images: {
        "res_05_20.png": "07de79e02eb7b7191391f7363ae6f7350d04fa8adc88312b78ac8182948269dd",
      },
      authors: ["Hajo"],
    },
    {
      model: "pkr0608",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_06_08.dat",
      name: "RES_06_08",
      images: {
        "res_06_08.png": "b90dc4c2746d928b0849eb508512d468126b5eb5dc332dc0ec7c3893e3634091",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0614",
      family: "residential",
      dat: "cityhouses/res/res_06_14.dat",
      name: "RES_06_14",
      images: {
        "res_06_14.png": "baa9fa43fc18e6c7f5fa9f1b3ae7bdb0750b4b5968e133f926d9ee9c89c6db91",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0705",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_07_05.dat",
      name: "RES_07_05",
      images: {
        "res_07_05.png": "0069370b43236c9c2ba73667c79121da730005f797d0b0d18220a69f8d6e8364",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0706",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_07_06.dat",
      name: "RES_07_06",
      images: {
        "res_07_06.png": "fb17e3a7cabbb4c3fe087c628317af46f4f7a8909b86752a3c18a749678e16d3",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0707",
      family: "residential",
      dat: "cityhouses/res/res_07_07.dat",
      name: "RES_07_07",
      images: {
        "res_07_07.png": "83bebe00824e11c0071732a04103fde291d79d2aae72d5bb4b79801a1a46e8e3",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0709",
      family: "residential",
      dat: "cityhouses/res/res_07_09.dat",
      name: "RES_07_09",
      images: {
        "res_07_09.png": "4963792995826516ed7b4f8c955b85ac7cc4c84518278892b62c454f0cdf034c",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0714",
      family: "residential",
      dat: "cityhouses/res/res_07_14.dat",
      name: "RES_07_14",
      images: {
        "res_07_14.png": "ceabae6f99d0b9e8c6af6d1ddfbac81a69fcc7639ce229d7cb195c7a91ceb03d",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0716",
      family: "residential",
      dat: "cityhouses/res/res_07_16.dat",
      name: "RES_07_16",
      images: {
        "res_07_16.png": "4899af116511b6b40a0370bb73cc8d190111ce45e0bba2c8be637c85f8d26f19",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0717",
      family: "residential",
      dat: "cityhouses/res/res_07_17.dat",
      name: "RES_07_17",
      images: {
        "res_07_17.png": "c94ab4d8bc899abba7eb8b58c10d2c56b1f8fb01b46fae07bca20d239b4c917b",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0718",
      family: "residential",
      dat: "cityhouses/res/res_07_18.dat",
      name: "RES_07_18",
      images: {
        "res_07_18.png": "48bccb2937eb0c93604c2753901840cfb5a0128a1f57d4dd801b485a06152eba",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0719",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_07_19.dat",
      name: "RES_07_19",
      images: {
        "res_07_19.png": "d5884b8f47059e4af42874d7a4bb51c8e5489be9c03fe99c067c7b314bfc7d40",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0813",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_08_13.dat",
      name: "RES_08_13",
      images: {
        "res_08_13.png": "90df6b64693d278b7357380e1b8c2e2016ed170a0740af539827bfab435749a6",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkr0814",
      family: "residential",
      dat: "cityhouses/res/res_08_14.dat",
      name: "RES_08_14",
      images: {
        "res_08_14.png": "e8c666d4ddd873d3b9866c9539ca47bfeb4a6624db5a27fc4288cce8554400c1",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0816",
      family: "residential",
      dat: "cityhouses/res/no-winter/res_08_16.dat",
      name: "RES_08_16",
      images: {
        "res_08_16.png": "9b520dd957b8511c9e44d5f23e0666797200bffd81aa761833b885b60cdfec60",
      },
      authors: ["Raven"],
    },
    {
      model: "pkr1002",
      family: "residential",
      dat: "cityhouses/res/res_10_02.dat",
      name: "RES_10_02",
      images: {
        "res_10_02.png": "444beb234e3a72fa58c6e4afd615a7aba56948b50a7599ef9a58c2d5e7bc93e4",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr1008",
      family: "residential",
      dat: "cityhouses/res/res_10_08.dat",
      name: "RES_10_08",
      images: {
        "res_10_08.png": "19abfe4a3abce0be281f8ba4638c9ae1596e3a43a05d6f04dba402d4a962ab98",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr1010",
      family: "residential",
      dat: "cityhouses/res/res_10_10.dat",
      name: "RES_10_10",
      images: {
        "res_10_10.png": "76b34e0b9cfe755537c92410fa55a73866bfd1aa0a8ff568643ece2ee523ea50",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0029",
      family: "brick",
      dat: "cityhouses/res/res_00_29.dat",
      name: "RES_00_29",
      images: {
        "res_00_29.png": "bee04afcdbfe11c9415b20c6f4b64b7971530eac68c0a92484f78d4ac242a616",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0124",
      family: "brick",
      dat: "cityhouses/res/res_01_24.dat",
      name: "RES_01_24",
      images: {
        "res_01_24.png": "b39b3f93e805a391315aac1d2e8f8f7855723cdcf7abb7035efd8bf34c2cb3f4",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0127",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_27.dat",
      name: "RES_01_27",
      images: {
        "res_01_27.png": "19746d69cd024e477f9fcb929d2c41f426b97d65752061a45612ea660034acc3",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0128",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_28.dat",
      name: "RES_01_28",
      images: {
        "res_01_28.png": "68289aeb3af892a4321996dcf19342f6d4b56f1bc1541b4a35ce5ff6f89f3043",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkr0129",
      family: "brick",
      dat: "cityhouses/res/res_01_29.dat",
      name: "RES_01_29",
      images: {
        "res_01_29.png": "f44141931101d1a32a8b3dc45363a3417515cb4f220107581fde326dd0bd5fec",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0131",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_31.dat",
      name: "RES_01_31",
      images: {
        "res_01_31.png": "0ab73944f08a0d65e3317aaf5780065c0e9ccfd03add24a5ea43a524032b7a38",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0133",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_33.dat",
      name: "RES_01_33",
      images: {
        "res_01_33.png": "82babe514a6142b54fdaa2bc6d768fb4ccfb3979bbab4fbd6bd9de732331c2c9",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0134",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_34.dat",
      name: "RES_01_34",
      images: {
        "res_01_34.png": "171a1b545a18b1ad7af4c19a4731b5e73be0f51e2841a24b913dc184c64036cf",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0135",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_35.dat",
      name: "RES_01_35",
      images: {
        "res_01_35.png": "f8ad8cb55234dabe174044846857f0634260c8ef359a9812847fc474d236a6b8",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0137",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_37.dat",
      name: "RES_01_37",
      images: {
        "res_01_37.png": "e0827741eb7fb3b390bae66f6ca9281b5582a3a061fa97313112cc3d0672bc7e",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0138",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_38.dat",
      name: "RES_01_38",
      images: {
        "res_01_38.png": "c266a3f01e856ea4547e09e7ae8d62b0ef1cf41f48b67b1a86f38b69095cdfe1",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0139",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_39.dat",
      name: "RES_01_39",
      images: {
        "res_01_39.png": "8f6bd29c0575c17337fee212b2073904ff306504cce2c73d2f49bc33c4c171cc",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0145",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_45.dat",
      name: "RES_01_45",
      images: {
        "res_01_45.png": "c71edebdae42d6bca6b7df39d6ed7f3f57cd439706340da2223d37fc92107226",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0146",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_46.dat",
      name: "RES_01_46",
      images: {
        "res_01_46.png": "31775fb69c4b7e94e0ad3797b1bba92dfe8323498ef0eb4b3cf726e801f01ef9",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0149",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_01_49.dat",
      name: "RES_01_49",
      images: {
        "res_01_49.png": "d2579bdba36ef8c24a40f34d8ef4a066b12b0ca2e5bd5872d1b66be7bb69fac2",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkr0219",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_02_19.dat",
      name: "RES_02_19",
      images: {
        "res_02_19.png": "16b44bb81d08cfc0b522e21afd4b496dabe618a1d908504fb4e39459e28a9a53",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0224",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_02_24.dat",
      name: "RES_02_24",
      images: {
        "res_02_24.png": "bf115ba166e272c8b6b5765cee36f1f67d54539e25d850866eac4cefcae9e773",
      },
      authors: ["Raven"],
    },
    {
      model: "pkr0227",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_02_27.dat",
      name: "RES_02_27",
      images: {
        "res_02_27.png": "4cdb2512c6896878e6641f2b89b2ffb8d9280e0655d20927386989f8edf24800",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0228",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_02_28.dat",
      name: "RES_02_28",
      images: {
        "res_02_28.png": "127868ccb48628dc65d7289140f7a7bb5e4946b3b2e8532e0b669596d0d8baea",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0327",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_03_27.dat",
      name: "RES_03_27",
      images: {
        "res_03_27.png": "17563278948484ac051bb244d7376eb43ae3d3f3478b68b0160df1ce29c98868",
      },
      authors: ["MHz"],
    },
    {
      model: "pkr0331",
      family: "brick",
      dat: "cityhouses/res/res_03_31.dat",
      name: "RES_03_31",
      images: {
        "res_03_31.png": "2025a7df54194dbc81bb6ee197a789072c5c0cf8bf9a89b36b02b24e29c0863d",
      },
      authors: ["Vitus", "Fabio Gonella"],
    },
    {
      model: "pkr0521",
      family: "brick",
      dat: "cityhouses/res/res_05_21.dat",
      name: "RES_05_21",
      images: {
        "res_05_21.png": "653cc1a3d35f33d17c214279bed03030274f7042456f1fbd926b1e6f3076696d",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0522",
      family: "brick",
      dat: "cityhouses/res/res_05_22.dat",
      name: "RES_05_22",
      images: {
        "res_05_22.png": "40fd7bb354423813d70bd050ff78965452ea714cb850d87e4a407b282c8e2da3",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0525",
      family: "brick",
      dat: "cityhouses/res/res_05_25.dat",
      name: "RES_05_25",
      images: {
        "res_05_25.png": "d82c2bbab39b39fd39e1d2d69dd0d3244bd1539fd9d0f807b0a63d967b86f171",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0527",
      family: "brick",
      dat: "cityhouses/res/res_05_27.dat",
      name: "RES_05_27",
      images: {
        "res_05_27.png": "ccd6fd08ebc2428db285bd2e8f603b2ec0151033e641af28267e5fddbc298cc0",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0528",
      family: "brick",
      dat: "cityhouses/res/res_05_28.dat",
      name: "RES_05_28",
      images: {
        "res_05_28.png": "4bae4f32a301ec01f0a538eb912daf77eae9cf3f55b988eb360dd98eee51ce7d",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0619",
      family: "brick",
      dat: "cityhouses/res/res_06_19.dat",
      name: "RES_06_19",
      images: {
        "res_06_19.png": "acc7eef160cce5dfb57e19042020bd4acaad63679698cbafc7dadbd69f0eec9d",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0621",
      family: "brick",
      dat: "cityhouses/res/res_06_21.dat",
      name: "RES_06_21",
      images: {
        "res_06_21.png": "fb68df06ed4e0061f6bef68d9d9968e0c4cc5485637820092342e6daa3a70252",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0622",
      family: "brick",
      dat: "cityhouses/res/res_06_22.dat",
      name: "RES_06_22",
      images: {
        "res_06_22.png": "fee9ded54423b59f5cbd46aa9a5cdccf8b2b8e849ad06e73135d8215446ec7bb",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0625",
      family: "brick",
      dat: "cityhouses/res/res_06_25.dat",
      name: "RES_06_25",
      images: {
        "res_06_25.png": "e9a38af393a7192b3d9d60b755da308f457b0aa1484a5dfaac3228ec5b6124fc",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0627",
      family: "brick",
      dat: "cityhouses/res/res_06_27.dat",
      name: "RES_06_27",
      images: {
        "res_06_27.png": "9950ddcdb376c359d52f79bb543019edc8494c60a2b90dc353d8ba394645330d",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0630",
      family: "brick",
      dat: "cityhouses/res/res_06_30.dat",
      name: "RES_06_30",
      images: {
        "res_06_30.png": "f6f81b6c2dfd202ca7727dd220b042053675ce2f6219fc0a6f264ace42f76f17",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0631",
      family: "brick",
      dat: "cityhouses/res/res_06_31.dat",
      name: "RES_06_31",
      images: {
        "res_06_31.png": "b31ec09893e8283383f410e47226a5c831c6468087723f1aa8de3e3e335f98a4",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0632",
      family: "brick",
      dat: "cityhouses/res/res_06_32.dat",
      name: "RES_06_32",
      images: {
        "res_06_32.png": "ab057e6d582f64cc0446f039d3285d5c2eb2d6aa48c2c35f25dcd24f0665e7b6",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0720",
      family: "brick",
      dat: "cityhouses/res/res_07_20.dat",
      name: "RES_07_20",
      images: {
        "res_07_20.png": "5e1c6ba0150866d2cf2a53cced3f6570ce5e0831292f16e75073cfba3fd233c9",
      },
      authors: ["Raven", "Fabio Gonella"],
    },
    {
      model: "pkr0721",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_07_21.dat",
      name: "RES_07_21",
      images: {
        "res_07_21.png": "a1f78d25e83d12813becac531e6c55e4e4e04cf7d6f32961bc3f48a2e1651329",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkr0722",
      family: "brick",
      dat: "cityhouses/res/res_07_22.dat",
      name: "RES_07_22",
      images: {
        "res_07_22.png": "294d17309cab1642a02a0bb2b6ad71a85e44b017bc18d1b0a9a52c97e01390ea",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0723",
      family: "brick",
      dat: "cityhouses/res/res_07_23.dat",
      name: "RES_07_23",
      images: {
        "res_07_23.png": "9f98668b6550491ab0dac9844f06afa03c97522ef49a83f99afb92a26a27305d",
      },
      authors: ["Raven", "Fabio Gonella"],
    },
    {
      model: "pkr0724",
      family: "brick",
      dat: "cityhouses/res/res_07_24.dat",
      name: "RES_07_24",
      images: {
        "res_07_24.png": "e9a8d7e9ec8add69296ffbf3262c774b7f578030c25c9649bcecb08ead903158",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0817",
      family: "brick",
      dat: "cityhouses/res/res_08_17.dat",
      name: "RES_08_17",
      images: {
        "res_08_17.png": "c4a687b705dc84b696b807a2b76d549bf35403d743a2e91eb238bdd4497071c4",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0819",
      family: "brick",
      dat: "cityhouses/res/res_08_19.dat",
      name: "RES_08_19",
      images: {
        "res_08_19.png": "823157a51e139a1f55369c242307ecb12573a533b58a56be04b052fb220b1f15",
      },
      authors: ["Raven", "Fabio Gonella"],
    },
    {
      model: "pkr0821",
      family: "brick",
      dat: "cityhouses/res/no-winter/res_08_21.dat",
      name: "RES_08_21",
      images: {
        "res_08_21.png": "d9adf3a3339ad276f4a3c55d1f63ca51803502fd8283e9cf5cdad9d471843342",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkr0831",
      family: "brick",
      dat: "cityhouses/res/res_08_31.dat",
      name: "RES_08_31",
      images: {
        "res_08_31.png": "67d4322b1a37c194b9102a579508d1cd224204d504c6759f5f8ae0981e505fd8",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0832",
      family: "brick",
      dat: "cityhouses/res/res_08_32.dat",
      name: "RES_08_32",
      images: {
        "res_08_32.png": "05753fe8835d979ef8472289773212e346413c1777895823808f7c21ddbcae0d",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0637",
      family: "brick",
      dat: "cityhouses/res/res_06_37.dat",
      name: "RES_06_37",
      images: {
        "res_06_37.png": "cc6c30761f5df6a5895975ce1ebd9d2563ab1bb94a216cc8503e3da58a17ca65",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0641",
      family: "brick",
      dat: "cityhouses/res/res_06_41.dat",
      name: "RES_06_41",
      images: {
        "res_06_41.png": "39c31ea31b942732ee9b6682b9c803e7d4d19c14ca29c439fc71f6b3eb706c5a",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0642",
      family: "brick",
      dat: "cityhouses/res/res_06_42.dat",
      name: "RES_06_42",
      images: {
        "res_06_42.png": "a0b350fd80be059d76c99ecaade676536ceafcfc681e1e14ae9fa7428e701f72",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0652",
      family: "brick",
      dat: "cityhouses/res/res_06_52.dat",
      name: "RES_06_52",
      images: {
        "res_06_52.png": "ec8c253962237d8eaf367371a0caa522b48fa2f705d86abdb583dcdc0427bc34",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0653",
      family: "brick",
      dat: "cityhouses/res/res_06_53.dat",
      name: "RES_06_53",
      images: {
        "res_06_53.png": "1b313dead71fbb1716edf028cc2bb6a98d46b1633eeb8bc0bde9dcbd5e5ee931",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0654",
      family: "brick",
      dat: "cityhouses/res/res_06_54.dat",
      name: "RES_06_54",
      images: {
        "res_06_54.png": "5da565cb33a19187656a1306efa7accec9d61a2134a796cf5b92f47d66f29205",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0834",
      family: "brick",
      dat: "cityhouses/res/res_08_34.dat",
      name: "RES_08_34",
      images: {
        "res_08_34.png": "901f89cd5f85151423d62dcfee5df4515d9d6f3557e462b7c98e8f757a0f348e",
      },
      authors: ["Raven", "Fabio Gonella"],
    },
    {
      model: "pkr0836",
      family: "brick",
      dat: "cityhouses/res/res_08_36.dat",
      name: "RES_08_36",
      images: {
        "res_08_36.png": "866b40c15743ebea8214069cbf27739d89b621d8d28ada8f553ccf0d696f16f1",
      },
      authors: ["Raven", "Fabio Gonella"],
    },
    {
      model: "pkr0843",
      family: "brick",
      dat: "cityhouses/res/res_08_43.dat",
      name: "RES_08_43",
      images: {
        "res_08_43.png": "ccb5dd14709932f3e0c838295d1e6807ba3dcfbd2aec92f5fc2ac197247181c1",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0935",
      family: "brick",
      dat: "cityhouses/res/res_09_35.dat",
      name: "RES_09_35",
      images: {
        "res_09_35.png": "86949662bcc6fc37b4134e5558cfaf340f3b962a10edcea5cdeaf0f2c6faf620",
      },
      authors: ["Rmax500", "Fabio Gonella"],
    },
    {
      model: "pkc0013",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_00_13.dat",
      name: "COM_00_13",
      images: {
        "com_00_13.png": "35b4f9de71774a63911ebf9813524929eb90927e07b253e770db8ab1dcc4a463",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0014",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_00_14.dat",
      name: "COM_00_14",
      images: {
        "com_00_14.png": "a4d6146d89c592c590377b51f3810c467ec2fe0305afd6e087f5571bd988e8fa",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0015",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_00_15.dat",
      name: "COM_00_15",
      images: {
        "com_00_15.png": "d20b40b87a83a7e9883ff070249a96a01f0da629e0bd669764a437d112e09200",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0018",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_00_18.dat",
      name: "COM_00_18",
      images: {
        "com_00_18.png": "af2fce7f9c70aeab37dff354e16a290ce4b305bbc7df0bc16a3d9d8c609021bb",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0019",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_00_19.dat",
      name: "COM_00_19",
      images: {
        "com_00_19.png": "53b139894d00b4e8b17ee5d33df827fed6e03c1cde78aff2b1ab4db51ceef0dd",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0126",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_01_26.dat",
      name: "COM_01_26",
      images: {
        "com_01_26.png": "a9cf3ed455914c218d14abd1c3db13d568321da7d7320469c99817892ab82904",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0128",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_01_28.dat",
      name: "COM_01_28",
      images: {
        "com_01_28.png": "0abb22eeb7f427f011b7e1a303498e52fba78eae003883615d68098ab2315913",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0147",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_01_47.dat",
      name: "COM_01_47",
      images: {
        "com_01_47.png": "b6691a756dc89249f31ad1340b645a56919d018aa86e8cb6c12df6e3f782cc05",
      },
      authors: ["Rmax500"],
    },
    {
      model: "pkc0321",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_03_21.dat",
      name: "COM_03_21",
      images: {
        "com_03_21.png": "0d26892689bfb0e1974e951ca3da64e451edaa461f7ef26fecee77919606f0f7",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0613",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_06_13.dat",
      name: "COM_06_13",
      images: {
        "com_06_13.png": "c5f1f72c3c73cacd2036eacf564de84a2aa0d754bcab6908ac2abcb869b11318",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0620",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_06_20.dat",
      name: "COM_06_20",
      images: {
        "com_06_20.png": "0dd6daf4078d17e70c5c725c71d83819aaad958f8070d402e28c1079eb443ddf",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0621",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_06_21.dat",
      name: "COM_06_21",
      images: {
        "com_06_21.png": "fee8c8d90b9bf07d7dbb479591e90252027ed8cbcd89d5565f339383a3faaed6",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0709",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_07_09.dat",
      name: "COM_07_09",
      images: {
        "com_07_09.png": "86af0633e1a8c5406f1b64c1b325c9395b0cf72b03bf7e9f8d447971457da241",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0719",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_07_19.dat",
      name: "COM_07_19",
      images: {
        "com_07_19.png": "8d0b40b053d9c2cbff036a00dad5904e416465e173e470703cc07f6682bcf5cf",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc1014",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_10_14.dat",
      name: "COM_10_14",
      images: {
        "com_10_14.png": "30b317a758b3ddde58ca7c792e544af520d2c2155565cce5d27a21ec0db8f766",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc1015",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_10_15.dat",
      name: "COM_10_15",
      images: {
        "com_10_15.png": "c72e2f48d86ff8a96719bb843756996b06126a2f5e40a90bd04a3ad99a1a54e9",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc1114",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_11_14.dat",
      name: "COM_11_14",
      images: {
        "com_11_14.png": "14ad7cc16652b7d01d2a60d5a89e9ff31abf08df7f6bfaf82502458fb8fc8049",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc2020",
      family: "brick",
      dat: "cityhouses/com/no-winter/com_20_12.dat",
      name: "COM_20_20",
      images: {
        "com_20_12.png": "b90ed00477aadeb77acb70c7c7523a9405b5ace520aba7d32a6cc28fb440ba91",
      },
      authors: ["AI", "prissi"],
    },
    {
      model: "pkc0918",
      family: "brick",
      dat: "cityhouses/com/com_09_18.dat",
      name: "COM_09_18",
      images: {
        "com_09_18.png": "56dd8a29c4c625c7f278f7206462c6664e51aa60a6b3af563c8f604e62c576cf",
      },
      authors: ["Gelion"],
    },
    {
      model: "pkr0556",
      family: "modern",
      dat: "cityhouses/res/res_05_56.dat",
      name: "RES_05_56",
      images: {
        "res_05_56.png": "dd6be9e56ba50ab19c7b1fe0298882ad34f4fb2b2c4d995957e3ee52016bf3db",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0560",
      family: "modern",
      dat: "cityhouses/res/res_05_60.dat",
      name: "RES_05_60",
      images: {
        "res_05_60.png": "f081ff9c4f3663507abdc456cdd099652231bd9b22b821a25e81b8c549ee8999",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0634",
      family: "modern",
      dat: "cityhouses/res/res_06_34.dat",
      name: "RES_06_34",
      images: {
        "res_06_34.png": "06a0063fb016b0abfce140ce69053137e754d39a50fdb6188addfd3fa0e42143",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0635",
      family: "modern",
      dat: "cityhouses/res/res_06_35.dat",
      name: "RES_06_35",
      images: {
        "res_06_35.png": "20a80da25dd455419b7329680589367f5e27a8906231e19d0939d356ab5be85f",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0638",
      family: "modern",
      dat: "cityhouses/res/res_06_38.dat",
      name: "RES_06_38",
      images: {
        "res_06_38.png": "a398d9c13282285d4a967e4d9c4bb0ac4dd9b39974b9b4dbdc2c948362529c9f",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0639",
      family: "modern",
      dat: "cityhouses/res/res_06_39.dat",
      name: "RES_06_39",
      images: {
        "res_06_39.png": "3b3294716f2f4ab909ddde9324da1e4496adde3b973fa8a7a31d440604503260",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0640",
      family: "modern",
      dat: "cityhouses/res/res_06_40.dat",
      name: "RES_06_40",
      images: {
        "res_06_40.png": "4a35a87dc032fd2faada9f2e0f73583c3c162d3a965ce9269a33c54c52f3d180",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0643",
      family: "modern",
      dat: "cityhouses/res/res_06_43.dat",
      name: "RES_06_43",
      images: {
        "res_06_43.png": "aee919e5d6031ee762b721d7170e0f98128ac89d1af843c14f636367244bb20f",
      },
      authors: ["Raven", "Fabio Gonella"],
    },
    {
      model: "pkr0647",
      family: "modern",
      dat: "cityhouses/res/res_06_47.dat",
      name: "RES_06_47",
      images: {
        "res_06_47.png": "c8b27c47282dc7c3620dc21319a62e74a24c16edc892d916f92ca00e6ec92bdc",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0648",
      family: "modern",
      dat: "cityhouses/res/res_06_48.dat",
      name: "RES_06_48",
      images: {
        "res_06_48.png": "b826f3c150730ac1bb82af8cdbb510eb1e4440a93a132ea0784ee941f8941820",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0655",
      family: "modern",
      dat: "cityhouses/res/res_06_55.dat",
      name: "RES_06_55",
      images: {
        "res_06_55.png": "dd41844ce191ddedc200cec60381474103986323584f553103498929bae96cef",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0656",
      family: "modern",
      dat: "cityhouses/res/res_06_56.dat",
      name: "RES_06_56",
      images: {
        "res_06_56.png": "2846748d47ade80a49ef243de5eca45374c305ad7252b5844d20eecb22720290",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0657",
      family: "modern",
      dat: "cityhouses/res/res_06_57.dat",
      name: "RES_06_57",
      images: {
        "res_06_57.png": "9680445ca6ac4d0377cc278433a0231095aa007ea6e9dc7ef1a9d1dc6509bcb6",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0658",
      family: "modern",
      dat: "cityhouses/res/res_06_58.dat",
      name: "RES_06_58",
      images: {
        "res_06_58.png": "6850e43957f33642c02fedf30c5721c6745097ab85f0456bed5d6873993735c4",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0660",
      family: "modern",
      dat: "cityhouses/res/res_06_60.dat",
      name: "RES_06_60",
      images: {
        "res_06_60.png": "259825ffcf8c262b925b1ba9a8bb9df0d62f3d06bc5a7e73b1fb68dff9140e5a",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0756",
      family: "modern",
      dat: "cityhouses/res/res_07_56.dat",
      name: "RES_07_56",
      images: {
        "res_07_56.png": "a0b6d2f2709f55606788e62fb064aeb0d841f7ad8ca3943eb40773daef71f5be",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0760",
      family: "modern",
      dat: "cityhouses/res/res_07_60.dat",
      name: "RES_07_60",
      images: {
        "res_07_60.png": "35135210257580318625f7540cb01aa0a04ae280a270c78253af4d8d41221d2b",
      },
      authors: ["MHz", "Fabio Gonella"],
    },
    {
      model: "pkr0845",
      family: "modern",
      dat: "cityhouses/res/res_08_45.dat",
      name: "RES_08_45",
      images: {
        "res_08_45.png": "b088e598f7ff10d75a07dcb52e31906ce7b6ffef4d4ac75db51e2dc5756541c9",
      },
      authors: ["Fabio Gonella", "MHz"],
    },
    {
      model: "pkr0856",
      family: "modern",
      dat: "cityhouses/res/res_08_56.dat",
      name: "RES_08_56",
      images: {
        "res_08_56.png": "bf5cb5dd7883cf6d75e72b1870df28cc7ccb159246e7cf60fb8d64240ac1e9eb",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr0945",
      family: "modern",
      dat: "cityhouses/res/res_09_45.dat",
      name: "RES_09_45",
      images: {
        "res_09_45.png": "63a5b3e9dbb4eb18008a2341078a90d2c06eec512cd389919cfb595105dd4b2e",
      },
      authors: ["Fabio Gonella", "Richard Wheeler (Zephyris)"],
    },
    {
      model: "pkr1029",
      family: "modern",
      dat: "cityhouses/res/res_10_29.dat",
      name: "RES_10_29",
      images: {
        "res_10_29.png": "84a8a1f7c185b31d0e5583216b48f232b1ee84f5cd3df0c2ea2744437a5cedf3",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr1045",
      family: "modern",
      dat: "cityhouses/res/res_10_45.dat",
      name: "RES_10_45",
      images: {
        "res_10_45.png": "6ebe838ae0a2626bac5aaa148c82d4b8eec3145661433802b47c02cb9d1ef673",
      },
      authors: ["Fabio Gonella"],
    },
    {
      model: "pkr1129",
      family: "modern",
      dat: "cityhouses/res/res_11_29.dat",
      name: "RES_11_29",
      images: {
        "res_11_29.png": "dd774ea4a8cde5e28095d7ba4349271340163a8a1646263b97b559dfe5ccc8c0",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr1145",
      family: "modern",
      dat: "cityhouses/res/res_11_45.dat",
      name: "RES_11_45",
      images: {
        "res_11_45.png": "d6d6ef58a4e954b189861773109c24e2eb225c421735a0beac9994b634366201",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr1146",
      family: "modern",
      dat: "cityhouses/res/res_11_46.dat",
      name: "RES_11_46",
      images: {
        "res_11_46.png": "04f74cd203c330fe8889ca4c35de6cdcd0f9063171ccff5d418de4e6d89d56a7",
      },
      authors: ["Patrick", "Fabio Gonella"],
    },
    {
      model: "pkr1147",
      family: "modern",
      dat: "cityhouses/res/res_11_47.dat",
      name: "RES_11_47",
      images: {
        "res_11_47.png": "422316245f8243e64caa1ae49ec366aa7559db52ab09f529b86c52715daf39cd",
      },
      authors: ["Fabio Gonella", "Trikky"],
    },
    {
      model: "pkc0022",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_00_22.dat",
      name: "COM_00_22",
      images: {
        "com_00_22.png": "e82e1769610278de39f93e6f9957e066282641ab611a32991d5f8e8ab8f26170",
      },
      authors: ["Propermike"],
    },
    {
      model: "pkc0023",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_00_23.dat",
      name: "COM_00_23",
      images: {
        "com_00_23.png": "5411388eed03a3bc471d2c5bb3e10f00b04c5e27a8f45b619069e420b40ef039",
      },
      authors: ["Propermike"],
    },
    {
      model: "pkc0060",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_00_60.dat",
      name: "COM_00_60",
      images: {
        "com_00_60.png": "ad31cee1afb650c638a6b854cc7acedb012dca0c2fddccd014b9e69b5b5537db",
      },
      authors: ["Joker"],
    },
    {
      model: "pkc0119",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_01_19.dat",
      name: "COM_01_19",
      images: {
        "com_01_19.png": "b535f82eb2545189e079979d3cb85f456743d685565635b1dda194abd3140410",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0121",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_01_21.dat",
      name: "COM_01_21",
      images: {
        "com_01_21.png": "b834fa623df3e39157f1a6d82ddfee32dfa895eb7db12e66fe3f587b7a3656d8",
      },
      authors: ["Propermike"],
    },
    {
      model: "pkc0129",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_01_29.dat",
      name: "COM_01_29",
      images: {
        "com_01_29.png": "63e9dc5404b43e755e90d14002725668dadd2a2a11046fedfb3e52d10d178d83",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0152",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_01_52.dat",
      name: "COM_01_52",
      images: {
        "com_01_52.png": "cd266e26778b462e90404d8f31c4e45813d7f3c2d2e43777c455f79a3990e1f4",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0160",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_01_60.dat",
      name: "COM_01_60",
      images: {
        "com_01_60.png": "fff6530d4c85ece230a4dc992cc2be00d3eabac06cb5a5842a032848f65a68e2",
      },
      authors: ["Joker"],
    },
    {
      model: "pkc0328",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_03_28.dat",
      name: "COM_03_28",
      images: {
        "com_03_28.png": "08cb6f03e6252c80b8ef7eaa90db1fb246c6c9d3e46d2b214f285cff0573ae51",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0520",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_05_20.dat",
      name: "COM_05_20",
      images: {
        "com_05_20.png": "72675c3b0da51c3a7588e9ccc14ff172758f7555dbffc1d05f434c1bea6cbd05",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkc0523",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_05_23.dat",
      name: "COM_05_23",
      images: {
        "com_05_23.png": "ab66d8bbb84e46212b9aaf4ac261895c85c8d55d5d9b77c01cf94d01aa0373be",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkc0626",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_26.dat",
      name: "COM_06_26",
      images: {
        "com_06_26.png": "72065a21d275c25c1e5ca8c56e5b640bec3efcdee5304ccb95f19c566326c161",
      },
      authors: ["Martin"],
    },
    {
      model: "pkc0627",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_27.dat",
      name: "COM_06_27",
      images: {
        "com_06_27.png": "7238c645841b8b25734195bc49cd463abd25a71a5651c26236024bd7678c23e0",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pkc0630",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_30.dat",
      name: "COM_06_30",
      images: {
        "com_06_30.png": "cfbea5e5d9902d7570a79000d589ba99f3e6d78346bbf35d58fd655219e7b60a",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0631",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_31.dat",
      name: "COM_06_31",
      images: {
        "com_06_31.png": "1556ec52fc5a408ec708597de7d5c51e47f76f428700d1937b8577b6d3ab9a7c",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0634",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_34.dat",
      name: "COM_06_34",
      images: {
        "com_06_34.png": "08b0389b14187c76ec8725d94997202cdc4f8d80c06439b65a0801dc1c42bebb",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkc0635",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_35.dat",
      name: "COM_06_35",
      images: {
        "com_06_35.png": "aaf2fdf15bbc4d593f906781e87f48aa870bc2a45207b4bf62c415ce37772ae8",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0636",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_36.dat",
      name: "COM_06_36",
      images: {
        "com_06_36.png": "24cf5aa5c3260aa99e2805a2460e75ffff472cb678dc9301736b499987dd6760",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0637",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_37.dat",
      name: "COM_06_37",
      images: {
        "com_06_37.png": "8843ee5772a2e1a3f78a0bb58c80d0eecafff764427ff50f7d93b151b1dfd5b6",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0638",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_38.dat",
      name: "COM_06_38",
      images: {
        "com_06_38.png": "42416c76a160bae46b27e19c6d097a3cce7d7a917b66e2ae74d5de6ecdf6b0ee",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0639",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_39.dat",
      name: "COM_06_39",
      images: {
        "com_06_39.png": "c72c96d696757a29f7d6f54c6d64f2b368cb448102a93d0a3403c09406e57d1c",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0640",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_40.dat",
      name: "COM_06_40",
      images: {
        "com_06_40.png": "5e72791d36f9d081186f1cd701cfa3df4de6de16ff9fdd8768aef7d8ec5e9a87",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0641",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_41.dat",
      name: "COM_06_41",
      images: {
        "com_06_41.png": "e5c08907e26fe1bb715d665ff7acca2ba0c78bf7bacef252bc5978b08057c1b1",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkc0643",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_43.dat",
      name: "COM_06_43",
      images: {
        "com_06_43.png": "03a36b6c738a410f7f1c7f8cdc335b706dcbe62ddc2a7d198a34d2c6bcf1c16e",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkc0645",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_45.dat",
      name: "COM_06_45",
      images: {
        "com_06_45.png": "80039da8e69bc7ae74476a882422165fa66c6e3d939905b8fd9e4dbe6a1319d0",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0646",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_46.dat",
      name: "COM_06_46",
      images: {
        "com_06_46.png": "42565f63d7ef8e04237b56e8dcbcfef9d71a69627101e587b24c29bb4b740e63",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0647",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_47.dat",
      name: "COM_06_47",
      images: {
        "com_06_47.png": "c5e20206e36fa32128dd244a3df66224e878a513db08da0f3d15e1b24165276a",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0648",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_48.dat",
      name: "COM_06_48",
      images: {
        "com_06_48.png": "6ba343eee254b46515de317da56ae3382f19b55741e40a46c7429291b82d5b6a",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0649",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_49.dat",
      name: "COM_06_49",
      images: {
        "com_06_49.png": "3e584e7449600150b162fbd52daff0d6fbe94f6a29878a190646c81f9d9de39b",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0650",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_50.dat",
      name: "COM_06_50",
      images: {
        "com_06_50.png": "f7fdef00640690ae5d55a328a035815c3cb30baa1830cfa78a00ae6bd803ba49",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0654",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_54.dat",
      name: "COM_06_54",
      images: {
        "com_06_54.png": "0d00bc71d6cfe8f2101a69fe35e01603d446ae0feb9942c2e8997a45dd2da57e",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0656",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_56.dat",
      name: "COM_06_56",
      images: {
        "com_06_56.png": "98c9eb88410ca48929ac045ccc8b08cdb6c34033de796b1d57714af5affb0838",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkc0657",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_57.dat",
      name: "COM_06_57",
      images: {
        "com_06_57.png": "5f472fe78ecfbc58583111ce9eb44ceeacf93d43e0bd0f75edf0b3b5ed723094",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkc0659",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_06_59.dat",
      name: "COM_06_59",
      images: {
        "com_06_59.png": "ef23cd82ae889476fa9700345a5b84db463f66aeaea9da7429eae0ca3fa1b088",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0720",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_07_20.dat",
      name: "COM_07_20",
      images: {
        "com_07_20.png": "b9f590ee8a93a14be626e0a1b1149a254abc167defed5f0086c9d9093ddf8733",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc0722",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_07_22.dat",
      name: "COM_07_22",
      images: {
        "com_07_22.png": "42d1a7bf573bd4924db1f107098d94409ea61770f81c8f16540580b666400ffa",
      },
      authors: ["Martin"],
    },
    {
      model: "pkc0818",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_08_18.dat",
      name: "COM_08_18",
      images: {
        "com_08_18.png": "f08ae6ba9737d3c03ce8671f1294b5d86221056c250ceb20d51d83d40ab58426",
      },
      authors: ["Propermike"],
    },
    {
      model: "pkc0833",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_08_33.dat",
      name: "COM_08_33",
      images: {
        "com_08_33.png": "29a08da634921ed6ce5bb25ae719b25b005ffb21a4b919ba97ca6e339601d816",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc0840",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_08_40.dat",
      name: "COM_08_40",
      images: {
        "com_08_40.png": "ee899c02a332bb6aaf59a6c36250e5127be7cba891c6c945fd2c49c072c3be27",
      },
      authors: ["Raven"],
    },
    {
      model: "pkc0860",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_08_60.dat",
      name: "COM_08_60",
      images: {
        "com_08_60.png": "5b11a447ca8369908239a8ebfb0b70eb544349fadcdc54b8f2e5e4e86dc9877d",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc1025",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_10_25.dat",
      name: "COM_10_25",
      images: {
        "com_10_25.png": "f6a1a3cc6bbbe781a606b28141f9fb2aacd3774bce48a4dd27469dbca4c44505",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkc1129",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_11_29.dat",
      name: "COM_11_29",
      images: {
        "com_11_29.png": "019aa1a321f52cbf03ccd23b2dafc0a582591bd908631f42a851757c98a184c8",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkc1133",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_11_33.dat",
      name: "COM_11_33",
      images: {
        "com_11_33.png": "99254fb93769c13872df77a7c7a45f95862c4a24614a3258cc561fae0193e1b7",
      },
      authors: ["MHz"],
    },
    {
      model: "pkc1145",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_11_45.dat",
      name: "COM_11_45",
      images: {
        "com_11_45.png": "ecf08bec9a6a56ec1f1a3bf43ec356b93dc9705a92ff5214aac3b2cdc3c4ce3b",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkc1148",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_11_48.dat",
      name: "COM_11_48",
      images: {
        "com_11_48.png": "b714b492611b03f08830be05857164ca9c4bcb24628186a891df1726621868bf",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkc1150",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_11_50.dat",
      name: "COM_11_50",
      images: {
        "com_11_50.png": "6424f78162c5a04dfba96fbddb3e424d9163bec04ee989fe80c6d3619923986b",
      },
      authors: ["Frans van Nispen"],
    },
    {
      model: "pkc1153",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_11_53.dat",
      name: "COM_11_53",
      images: {
        "com_11_53.png": "1741ef0d4dc14def1897db4c64deef3ccd84a09be51db5ac7e68574764fc1edb",
      },
      authors: ["BlackBox"],
    },
    {
      model: "pkc1159",
      family: "modern",
      dat: "cityhouses/com/no-winter/com_11_59.dat",
      name: "COM_11_59",
      images: {
        "com_11_59.png": "d57bf3206f841b34e23f024086c174004e4559bdb3e25637a5562e4328c4cf4e",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0005",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_00_05.dat",
      name: "IND_00_05",
      images: {
        "ind_00_05.png": "ad3b888e0c60533de50a26e0ef689c050b0f3417cbe023dc9a983b50b9ce88d6",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0014",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_00_14.dat",
      name: "IND_00_14",
      images: {
        "ind_00_14.png": "b7b440a6927ff4fa351776f30837eb101f506c4b6d7284e46bd2e00457f3af67",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0016",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_00_16.dat",
      name: "IND_00_16",
      images: {
        "ind_00_16.png": "cccb931fcefd8f5bf195e1b4d2b3ccc7d83b30f226486c71c254df67b9fef8d0",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0017",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_00_17.dat",
      name: "IND_00_17",
      images: {
        "ind_00_17.png": "ae763b046d9e6220f139568a63383aaba41374a7d0d6321707ed84bb88903db9",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0020",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_00_20.dat",
      name: "IND_00_20",
      images: {
        "ind_00_20.png": "bc777250c88ad300fdf32dc880a0fc5637602a68af5788df0b27b9bcf963688d",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0021",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_00_21.dat",
      name: "IND_00_21",
      images: {
        "ind_00_21.png": "20a5b07bf72f38426cd9da5cd4713b96d09030e86cf8d53a1e3cb73c6e22a0d2",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0028",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_00_28.dat",
      name: "IND_00_28",
      images: {
        "ind_00_28.png": "36b5c61938ec39ff1e7fe85ea3f7af284f5e23deb768427d660665c7493a382e",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0106",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_01_06.dat",
      name: "IND_01_06",
      images: {
        "ind_01_06.png": "118236757fd24f5807dfb3fe8a94aebe695c9380e7ed8640d9cc53eca2123687",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0115",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_01_15.dat",
      name: "IND_01_15",
      images: {
        "ind_01_15.png": "daf6acb273ca13d274a1a24c204201b7751224a6712be70bba430ee4aa456a91",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0120",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_01_20.dat",
      name: "IND_01_20",
      images: {
        "ind_01_20.png": "74bbf5ee5ccc9c1f09cdf7b1190fa5a27bc953ffcc1f75079a88097ebf364e34",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0135",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_01_35.dat",
      name: "IND_01_35",
      images: {
        "ind_01_35.png": "06a952b17b0660eeb0a16d3bacae7bfe35c0d60a87ab88386fb054acaaed1403",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0136",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_01_36.dat",
      name: "IND_01_36",
      images: {
        "ind_01_36.png": "581c5e1610fda0a0d8774c0cd9e9a8f85820cdf9a3f00013782a253e6361c17f",
      },
      authors: ["BlackBox"],
    },
    {
      model: "pki0215",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_02_15.dat",
      name: "IND_02_15",
      images: {
        "ind_02_15.png": "8ceba3182f5d1d207422db35f21df5c0e9ed9571b47a878e40c980ab8740c70d",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0505",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_05.dat",
      name: "IND_05_05",
      images: {
        "ind_05_05.png": "c895da0244239f45fc1418a9c5843e9d94d86989d242fcebb89d8ee6ba6aeacd",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0506",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_06.dat",
      name: "IND_05_06",
      images: {
        "ind_05_06.png": "84387c1a045750e9c36856e559c96e25ccbfbfea55491d39accd3fb31a6c9718",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0508",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_08.dat",
      name: "IND_05_08",
      images: {
        "ind_05_08.png": "8ca662141bda45a278cf30f2d4e1368853a9685cea96ba503f1dcd427145a75f",
      },
      authors: ["Napik"],
    },
    {
      model: "pki0509",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_09.dat",
      name: "IND_05_09",
      images: {
        "ind_05_09.png": "fa9233712b8b3d654a0c5eb55d94ff0b2d61d4c463b973a320b0cbbe81373bfb",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0510",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_10.dat",
      name: "IND_05_10",
      images: {
        "ind_05_10.png": "15b06881f1494ec4b0a37bacd98b74e8d8ed7cf708bf98eee34079de356979c1",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0511",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_11.dat",
      name: "IND_05_11",
      images: {
        "ind_05_11.png": "f3b3e7e82e6108f86b9a6b2df7e4cb4653b8e24d58dc75e7a63a05956afefb50",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0512",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_12.dat",
      name: "IND_05_12",
      images: {
        "ind_05_12.png": "7ab1c0c637455933086ae96c2f3aece5a14528d2e3c5366aa1f38167dd8904bf",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0513",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_13.dat",
      name: "IND_05_13",
      images: {
        "ind_05_13.png": "1081e20cd3f160cf29505d1df34babd114bd3ca977d453cd06afa0f1e996e9a8",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0514",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_14.dat",
      name: "IND_05_14",
      images: {
        "ind_05_14.png": "7f530fb3473c987a996cf79ab52c902284ea0503bb2f61d768f6ee0ed37407d9",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0515",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_15.dat",
      name: "IND_05_15",
      images: {
        "ind_05_15.png": "8b81d97e8b804cbdbc35ab372f62c3f0e836a04e4e78153a71690ba95f5accca",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0518",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_18.dat",
      name: "IND_05_18",
      images: {
        "ind_05_18.png": "c600de79592fa8d2a6183b2eb9c7796db7b8b88867f23662e5e6437cdaeef97b",
      },
      authors: ["Napik"],
    },
    {
      model: "pki0519",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_19.dat",
      name: "IND_05_19",
      images: {
        "ind_05_19.png": "884a298ba592250abf9ead166ff375d0d640cf41010b2ca12089347eba61cc5f",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0520",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_20.dat",
      name: "IND_05_20",
      images: {
        "ind_05_20.png": "cdbbd402b5b6bd76eb910c96180008870138c1ce8c087b8e783b157823557abf",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0522",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_22.dat",
      name: "IND_05_22",
      images: {
        "ind_05_22.png": "54a1ae030579cb66bcda473ecc5a1cf23dd4f49ccf36287e49bacd79d1a770dc",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0525",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_25.dat",
      name: "IND_05_25",
      images: {
        "ind_05_25.png": "0afb0f9721a2b6390596fcd49ad37cf3c9a393daf53d7fad75a170cdd38122cb",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0526",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_26.dat",
      name: "IND_05_26",
      images: {
        "ind_05_26.png": "87c8a10ed05307208056862066cf48ec165d88e54e0a486a61e05b10abd66fe7",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0527",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_27.dat",
      name: "IND_05_27",
      images: {
        "ind_05_27.png": "7d0f8d6c7a094f0f39ff8d7f2452d22b1e4df28ac2c3b22d8f090989146cc763",
      },
      authors: ["Napik"],
    },
    {
      model: "pki0529",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_05_29.dat",
      name: "IND_05_29",
      images: {
        "ind_05_29.png": "0e85296b0627b47ad88bd579bb8c3888440aebd69a44a4137b1bb2a304bcedff",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0604",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_04.dat",
      name: "IND_06_04",
      images: {
        "ind_06_04.png": "7d3e5edc2c583dec00904cbe9e8e040248463a1b5a6aee7611aafe754391fb7c",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0605",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_05.dat",
      name: "IND_06_05",
      images: {
        "ind_06_05.png": "05441ce48d5f5355334e03c9e2645236e592edd3ab3e79446318adb62d17c792",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0606",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_06.dat",
      name: "IND_06_06",
      images: {
        "ind_06_06.png": "a102a47a6b5af58503a9490013f85b956ea830ce0cc465bbaa0aba3f42346290",
      },
      authors: ["Raven"],
    },
    {
      model: "pki0607",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_07.dat",
      name: "IND_06_07",
      images: {
        "ind_06_07.png": "17ac08663504b2404e539b059080d1c91b79fa7cd3cb59e9c73694f455d6267a",
      },
      authors: ["Raven"],
    },
    {
      model: "pki0608",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_08.dat",
      name: "IND_06_08",
      images: {
        "ind_06_08.png": "1bf84d5cce22e38b7608067dd2fdb65c38c67488e9a880f8bec6a33aae131761",
      },
      authors: ["Raven"],
    },
    {
      model: "pki0609",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_09.dat",
      name: "IND_06_09",
      images: {
        "ind_06_09.png": "165e99f0067a22084b21c62c5cdfbd8de574da14b5011be697ec017bdd68308c",
      },
      authors: ["Raven"],
    },
    {
      model: "pki0610",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_10.dat",
      name: "IND_06_10",
      images: {
        "ind_06_10.png": "3dcbe397238adbc660b46cf7c9b98b0fa7759fd267834878362592844b83f610",
      },
      authors: ["Raven"],
    },
    {
      model: "pki0611",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_11.dat",
      name: "IND_06_11",
      images: {
        "ind_06_11.png": "a2d2aad41189bea0955280ccd029ebcc092ba4ebdf1bde14f21c6b3e507e344f",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0615",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_15.dat",
      name: "IND_06_15",
      images: {
        "ind_06_15.png": "1827b6d9f49360ebd889c931bed0c5ecc28b5556e67fc04fe6c75eb6008a40c6",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0617",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_17.dat",
      name: "IND_06_17",
      images: {
        "ind_06_17.png": "d5c5f04143cfa42859ccf5e2a82ca692d1d2b16d0e000c034ab21faa40a7ab04",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0618",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_18.dat",
      name: "IND_06_18",
      images: {
        "ind_06_18.png": "c263740ea0e34fb95058993e16f771af097e3008a25a86775da092a9cea1922b",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0625",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_25.dat",
      name: "IND_06_25",
      images: {
        "ind_06_25.png": "3367a64780b321d07513597333ef86bac669ea263b1ce4383e0ec0a8a9cfa04a",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0630",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_30.dat",
      name: "IND_06_30",
      images: {
        "ind_06_30.png": "19cbd9b46c3f2b85b8385164076f2e27c4018eab1ab60611c70968a45eb027fc",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0631",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_31.dat",
      name: "IND_06_31",
      images: {
        "ind_06_31.png": "49d14a7b66f93808f5179346a2b6c6552065a45355e3b7315843861f316e3ee8",
      },
      authors: ["Hajo"],
    },
    {
      model: "pki0633",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_33.dat",
      name: "IND_06_33",
      images: {
        "ind_06_33.png": "0df75f60b9d6732bda5f179fa51a9a31bd91ed5dbc7472cdc866909f100bdcad",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0636",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_36.dat",
      name: "IND_06_36",
      images: {
        "ind_06_36.png": "247d089ad80acb3c31728a69b010758840887def3d94e6d41995385049a8b531",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0645",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_45.dat",
      name: "IND_06_45",
      images: {
        "ind_06_45.png": "782e6f82749bb2a6ab43ffbcf9a4b6df076ff715cbd5abf89cb1db0d56c7f776",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0653",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_53.dat",
      name: "IND_06_53",
      images: {
        "ind_06_53.png": "bd92d38ecbb48c351610b4c73c443e93651137b43c49ef2c8d5f6dad74f40f39",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0659",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_06_59.dat",
      name: "IND_06_59",
      images: {
        "ind_06_59.png": "87ee72fe31cf333c802e03fdb743e0d7d468557ac233464d14f450e338ecccb5",
      },
      authors: ["BlackBox"],
    },
    {
      model: "pki0704",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_07_04.dat",
      name: "IND_07_04",
      images: {
        "ind_07_04.png": "fc3d48f7d4be447deda316abe084e914534f8ee46429e6cf7ef727287ecfd89d",
      },
      authors: ["Raven"],
    },
    {
      model: "pki0709",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_07_09.dat",
      name: "IND_07_09",
      images: {
        "ind_07_09.png": "d372ccb29d11b4d16b00fc2f920c99e3e8f3cd5a918c0cf5cd3b289f30a0313a",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0710",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_07_10.dat",
      name: "IND_07_10",
      images: {
        "ind_07_10.png": "86e17516667d45871c8f79cfa0c8e06b28523d90ad6e2b8a7f81e158b851f02d",
      },
      authors: ["Raven"],
    },
    {
      model: "pki0715",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_07_15.dat",
      name: "IND_07_15",
      images: {
        "ind_07_15.png": "9984d178f506b5c67ff0c00d3652df15bcba2b0eee6cd071b63a045abf619719",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0717",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_07_17.dat",
      name: "IND_07_17",
      images: {
        "ind_07_17.png": "a04753cd3767503f6a7c83896e475ad097949cbc5bcdb679394f36f82052ffdf",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0816",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_08_16.dat",
      name: "IND_08_16",
      images: {
        "ind_08_16.png": "3ecc90fbc3c2bb62aec9221f92b94d87ccedf3418520203d85b5118232d57b1c",
      },
      authors: ["MHz"],
    },
    {
      model: "pki0831",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_08_31.dat",
      name: "IND_08_31",
      images: {
        "ind_08_31.png": "ac2d4bf4063e5f3f3b35670edef6735bc54ffde12cbceb678e3bfa8525b2845f",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki0836",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_08_36.dat",
      name: "IND_08_36",
      images: {
        "ind_08_36.png": "2e8f48cf80e78236c4195ea21965138a228039c6729764a5893dc37913f61bdf",
      },
      authors: ["MHz"],
    },
    {
      model: "pki1016",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_10_16.dat",
      name: "IND_10_16",
      images: {
        "ind_10_16.png": "1b87ad086a99aa89712a897b763ee6efc92a6c24824dd50e831dfd3bb7a4d24d",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki1017",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_10_17.dat",
      name: "IND_10_17",
      images: {
        "ind_10_17.png": "d17ff81113ba1ddd2ee7c9f13f69ae473310fd586b4ca2bf5ab32775ca93a979",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki1019",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_10_19.dat",
      name: "IND_10_19",
      images: {
        "ind_10_19.png": "0a9c5d42434b74889aa234500247c8558002c477b2df50daf9b7a67056027174",
      },
      authors: ["MHz"],
    },
    {
      model: "pki1023",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_10_23.dat",
      name: "IND_10_23",
      images: {
        "ind_10_23.png": "3d03c8523a27f1846aa919a7294d51b9b5d65d7f802f069d4283f5721aee6657",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki1026",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_10_26.dat",
      name: "IND_10_26",
      images: {
        "ind_10_26.png": "55b112933bdbe0a66791bb21b83f3ecde37949cb15ef08e00fb264778bf25c3a",
      },
      authors: ["Patrick"],
    },
    {
      model: "pki1116",
      family: "industrial",
      dat: "cityhouses/ind/no-winter/ind_11_16.dat",
      name: "IND_11_16",
      images: {
        "ind_11_16.png": "fb886cc3396e521331ad4fe23a7be09140aa304db86be13ac72b0e24ae3302bd",
      },
      authors: ["Patrick"],
    },
    {
      model: "pkchurch02",
      family: "civic",
      dat: "special_buildings/city/church_02.dat",
      name: "CHURCH_02",
      images: {
        "church_02.png": "326437fd5636479a616ae8c459016ca4b0a4e3ee164737440ca1b2b309b33cd9",
      },
      authors: ["MHz", "mEGa"],
    },
    {
      model: "pkchurch03",
      family: "civic",
      dat: "special_buildings/city/church_03.dat",
      name: "CHURCH_03",
      images: {
        "church_03.png": "8e3b900f2caf9ea871ca57e7d12d6812ddec75cc80fed62e5290070a2c9ac5e9",
      },
      authors: ["MHz", "mEGa"],
    },
    {
      model: "pkchurch04",
      family: "civic",
      dat: "special_buildings/city/church_04.dat",
      name: "CHURCH_04",
      images: {
        "church_04.png": "fec500fcfc9013effcc66342451109d6533010bf4e23abba2a59f30275469188",
      },
      authors: ["MHz", "mEGa"],
    },
    {
      model: "pkchurch06",
      family: "civic",
      dat: "special_buildings/city/church_06.dat",
      name: "CHURCH_06",
      images: {
        "church_06.png": "abf72bd6d997dc7521343e2e08458bd1060e9cfcf84415a4dc08578aba035842",
      },
      authors: ["Raven", "mEGa"],
    },
    {
      model: "pkjustice",
      family: "civic",
      dat: "special_buildings/city/justice.dat",
      name: "JUSTICE",
      images: {
        "justice.png": "8a3f6e591b1b56d1527015358057287b308a0b0c31eedd2f10b2c255846eecc6",
      },
      authors: ["MHz", "mEGa"],
    },
    {
      model: "pkrmaxclocktower",
      family: "civic",
      dat: "special_buildings/city/rmax_clock_tower.dat",
      name: "rmax_clock_tower",
      images: {
        "rmax_clock_tower.png": "68dca56957f0fe7ce8af9238524ed3137ab9f3b6d76638ebc29590c972a4a8c8",
      },
      authors: ["Rmax500", "mEGa"],
    },
    {
      model: "pkstbenedictchurch",
      family: "civic",
      dat: "special_buildings/city/st_benedict_church.dat",
      name: "st_benedict_church",
      images: {
        "st_benedict_church.png":
          "e6fd5551dc044b5a288fa1356d82b236a6ea8a93e61b831fbe48fa57a414ecce",
      },
      authors: ["Rmax500", "mEGa"],
    },
    {
      model: "pkstpeter",
      family: "civic",
      dat: "special_buildings/city/st_peter.dat",
      name: "ST_PETER",
      images: {
        "st_peter.png": "7f3f0fb1f4b9619d316f0476322aab3731330f9b9d1cfa544ae2a8f8cfd9c070",
      },
      authors: ["MiP", "mEGa"],
    },
    {
      model: "pkrussiancathedral",
      family: "civic",
      dat: "special_buildings/city/russian_cathedral.dat",
      name: "Russian_Cathedral",
      images: {
        "russian_cathedral.png": "344656aa7cc1a2ca377dabe6e84801e2bf831f4a623c413b1f2e1fc0af5a9c5f",
      },
      authors: ["Rmax500", "mEGa"],
    },
    {
      model: "pkrmaxmosque",
      family: "civic",
      dat: "special_buildings/city/rmax_mosque.dat",
      name: "rmax_mosque",
      images: {
        "rmax_mosque.png": "17b351d8a8f7c6e5cb7a09b276ae6b3013d8c10d275b8aeaa4ec5d8323ce419c",
      },
      authors: ["Rmax500", "mEGa"],
    },
    {
      model: "pkobservatory",
      family: "civic",
      dat: "special_buildings/city/observatory.dat",
      name: "OBSERVATORY",
      images: {
        "observatory.png": "68f573e24a0b50391dadb74253b65ce2231014219d3bfae474628ce54806d0f7",
      },
      authors: ["MHz", "mEGa"],
    },
    {
      model: "pktriumph",
      family: "civic",
      dat: "special_buildings/city/triumph.dat",
      name: "TRIUMPH",
      images: {
        "triumph.png": "384ece3faac9f411775b743325aa489a1711cb2c473b64a6c8b2cbc9abbb0b8a",
      },
      authors: ["MHz", "mEGa"],
    },
    {
      model: "pksecessionchapel",
      family: "civic",
      dat: "special_buildings/landscape/secession_chapel.dat",
      name: "Secession_Chapel",
      images: {
        "secession_chapel.png": "e2271df54fb25571899583101088d24b019d44d5c5f0a73691b0cdb37548c054",
      },
      authors: ["Gelion"],
    },
    {
      model: "pkpagoda01",
      family: "civic",
      dat: "special_buildings/landscape/pagoda01.dat",
      name: "Pagoda01",
      images: {
        "pagoda01.png": "c4dd23cb4c2cb40898f6f839ee75742903918e1dad5f1b6c9238ba023770ba24",
      },
      authors: ["Rmax500", "mEGa"],
    },
    {
      model: "pktvtower1",
      family: "civic",
      dat: "special_buildings/landscape/tv_tower_1.dat",
      name: "TV_TOWER_1",
      images: {
        "tv_tower_1.png": "4cae9cee0d1191ceba56fa30f29625a14b6cdb1037d6efd54523cc0b7f1943d8",
      },
      authors: ["A. Brose", "mEGa"],
    },
    {
      model: "pkoldhouse0",
      family: "civic",
      dat: "special_buildings/city/old_house_0.dat",
      name: "OLD_HOUSE_0",
      images: {
        "old_house_0.png": "cb13f94508e3d49c9815f2a5a2bc0ddb19cce8b16a25b03256619fafaf0a6f65",
      },
      authors: ["Napik", "mEga"],
    },
    {
      model: "pksmallmanor",
      family: "civic",
      dat: "special_buildings/landscape/small_manor.dat",
      name: "SMALL_MANOR",
      images: {
        "small_manor.png": "efc465fe905eebad354a3c2b6ffeed6d2e875f8e9366465dde98c5c936ba562c",
      },
      authors: ["MHz", "mEGa"],
    },
    {
      model: "pk01city",
      family: "civic",
      dat: "special_buildings/townhalls/city-townhalls-128.dat",
      name: "01_CITY",
      images: {
        "town1.png": "002b8296d594a16baa054f3e2e04b390db0c38b45ac6ccd22050b303f1fcde7d",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pk03city",
      family: "civic",
      dat: "special_buildings/townhalls/city-townhalls-128.dat",
      name: "03_CITY",
      images: {
        "town3.png": "0fc69db91545d6fcab7923a32db44862a530fc4c7c460b66f3dab6a4d91e8c38",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pk04city",
      family: "civic",
      dat: "special_buildings/townhalls/city-townhalls-128.dat",
      name: "04_CITY",
      images: {
        "town4.png": "b4fd6baad281844ad90380b0db561bd559968bbf2dbc3523d53cc88f2ba73052",
      },
      authors: ["Peter J. Dobrovka"],
    },
    {
      model: "pklibraryholygenevieve",
      family: "civic",
      dat: "special_buildings/city/library_holy_genevieve.dat",
      name: "library_holy_genevieve",
      images: {
        "library_holy_genevieve.png":
          "8a27f54a63759a7791e095f5cfeab6ffc14136d9a4a2a7ae25db9aeef62f50f2",
      },
      authors: ["mEGa"],
    },
    {
      model: "pkmuseum0",
      family: "civic",
      dat: "special_buildings/city/no-winter/museum_0.dat",
      name: "MUSEUM_0",
      images: {
        "museum_0.png": "efdec8d1c8e1fa151b118de2378b79eb80954943225eb24053cc417781174b55",
      },
      authors: ["MHz"],
    },
    {
      model: "pksacredheartchurch",
      family: "civic",
      dat: "special_buildings/city/sacred_heart_munchen.dat",
      name: "Sacred_heart_church",
      images: {
        "sacred_heart_munchen.png":
          "981ffaf454ff3f68bc7bbe230baa034b68e740a928a2910b1eb8b8d1b53c375f",
      },
      authors: ["mEGa"],
    },
    {
      model: "pkhighschool2",
      family: "civic",
      dat: "special_buildings/city/high_school_2.dat",
      name: "HIGH_SCHOOL_2",
      images: {
        "high_school_2.png": "dccf7a2ae62c3815d9dc93ae1194a1e94fdfd82fa436d7aef3ae543249972630",
      },
      authors: ["mEGa"],
    },
    {
      model: "pkelementaryschool2",
      family: "civic",
      dat: "special_buildings/city/elementary_school_2.dat",
      name: "ELEMENTARY_SCHOOL_2",
      images: {
        "elementary_school_2.png":
          "00ff0f022badcc775372d5e9a1c22c92fdb32e6fe9bad6e074fc1e57d96592b5",
      },
      authors: ["MHz", "mEGa"],
    },
    {
      model: "pkmthotel0",
      family: "civic",
      dat: "special_buildings/landscape/mt_hotel_0.dat",
      name: "MT_HOTEL_0",
      images: {
        "mt_hotel_0.png": "fc3f2442db15fc81dbfb5cf33e0602b4f4c0920c34657b1ff327dd6e4e605bcb",
      },
      authors: ["Napik"],
    },
    {
      model: "pkchurch05",
      family: "civic",
      dat: "special_buildings/city/church_05.dat",
      name: "CHURCH_05",
      images: {
        "church_05.png": "417851a20178dda91c4dcdebe5e735df219619d48f83b08a7574cb7652064cb1",
      },
      authors: ["MHz", "mEGa"],
    },
    {
      model: "pkmanor0",
      family: "civic",
      dat: "special_buildings/landscape/no-winter/manor_0.dat",
      name: "MANOR_0",
      images: {
        "manor_0.png": "1737cd9be96bf06787d3ce297a798c01f0d972dc018c6a16e4f2b59e2cfa13fb",
      },
      authors: ["Napik"],
    },
  ] as SimutransSpec[],
};
