// Invented: rive-runtime declares some classes `final`; the override still belongs to them.
namespace rive
{
class FinalThing final : public FinalThingBase
{
public:
  bool claimsArtboardSlot(ImportStack& importStack) const override
  {
    return false;
  }
};
} // namespace rive
