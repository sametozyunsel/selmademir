import type { BlogEvent, BlogPost } from "../../shared/blog";

export const seedPosts: BlogPost[] = [
  {
    id: "seed-yavaslamak",
    title: "Biraz yavaşlayıp yeniden bakmak",
    slug: "biraz-yavaslayip-yeniden-bakmak",
    summary: "Gündelik hayatın küçük aralıklarında kendimize açtığımız sakin bir yer üzerine.",
    content: `Bazı günler, yapılacaklar listesi uzadıkça kendimize ayırdığımız zaman kısalıyor. Oysa yavaşlamak, her şeyi bırakmak değil; neye gerçekten dikkat etmek istediğimizi yeniden seçmek belki.\n\nSabah ışığının duvara düşüşünü fark etmek, kahveyi acele etmeden içmek, aklımızdan geçenleri birkaç satırla kâğıda bırakmak… Küçük görünen bu anlar, günün ritmini değiştirebiliyor.\n\nBu yazı, daha fazlasını değil; bize iyi gelen şeylere biraz daha yakından bakmayı hatırlatıyor.`,
    coverImage: "/manus-storage/public/async-images/vjbocQqjqKALesX1YkklP4/image-2.webp",
    category: "Gündelik hayat",
    date: "2026-12-08",
    readingTime: 4,
    published: true,
  },
  {
    id: "seed-notlar",
    title: "Kendime bıraktığım küçük notlar",
    slug: "kendime-biraktigim-kucuk-notlar",
    summary: "Bir defterin kenarına düşülen cümlelerin bazen nasıl yol gösterdiğini anlatan kısa bir yazı.",
    content: `Not almak, düşünceleri düzene sokmaktan fazlası. Bazen henüz adını koyamadığımız bir duygunun yanına küçük bir işaret bırakmak.\n\nDefterin sayfaları, günün içinden seçtiğimiz ayrıntıları saklıyor: unutmak istemediğimiz bir cümleyi, sonra dönüp bakacağımız bir fikri, kendimize verdiğimiz ufak bir sözü.`,
    coverImage: "/manus-storage/public/async-images/vjbocQqjqKALesX1YkklP4/image-1.webp",
    category: "Not defteri",
    date: "2026-11-21",
    readingTime: 3,
    published: true,
  },
  {
    id: "seed-bulusma",
    title: "Bir araya gelmenin iyi gelen hâli",
    slug: "bir-araya-gelmenin-iyi-gelen-hali",
    summary: "Dinlemek, paylaşmak ve ortak bir masa etrafında buluşmak üzerine düşünceler.",
    content: `Bazen yeni bir fikir, tek başımıza düşünürken değil; başka birinin anlattığını dikkatle dinlerken beliriyor. Bir masa etrafında kurulan sohbet, bize dünyaya başka bir pencereden bakmayı öğretebiliyor.\n\nBu yüzden buluşmaların en güzel yanı, büyük cevaplar değil; eve dönerken yanımızda taşıdığımız küçük sorular.`,
    coverImage: "/manus-storage/public/async-images/vjbocQqjqKALesX1YkklP4/image-2.webp",
    category: "Buluşmalar",
    date: "2026-10-30",
    readingTime: 5,
    published: true,
  },
];

export const seedEvents: BlogEvent[] = [
  {
    id: "seed-kagit-ve-sohbet",
    title: "Kâğıt, kahve ve sohbet",
    slug: "kagit-kahve-ve-sohbet",
    date: "2027-01-24T14:00:00+03:00",
    venue: "Yer bilgisi yakında duyurulacak",
    description: "Yazmak, dinlemek ve gündelik hayattan küçük hikâyeler paylaşmak için samimi bir buluşma. Tarih ve katılım ayrıntıları güncellenecektir.",
    published: true,
  },
];
