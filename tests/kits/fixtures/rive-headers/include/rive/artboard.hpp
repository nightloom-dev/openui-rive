// Trimmed from rive-runtime d729d2a3 include/rive/artboard.hpp: the override belongs to Artboard, not to the classes
// declared before and after it.
namespace rive
{
class ArtboardInstanceCount : public RefCnt<ArtboardInstanceCount>
{
};

class Artboard : public ArtboardBase, public ShapePaintContainer
{
public:
  // An artboard is slot 0 of its own list (Component::import), never a slot
  // in the artboard read before it.
  bool claimsArtboardSlot(ImportStack& importStack) const override
  {
    return false;
  }
};

class ArtboardInstance : public Artboard
{
};
} // namespace rive
